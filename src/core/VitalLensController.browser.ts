import { VitalLensControllerBase } from './VitalLensController.base';
import { MethodConfig, VitalLensOptions, VitalLensResult } from '../types/core';
import { IRestClient } from '../types/IRestClient';
import { RestClient } from '../utils/RestClient.browser';
import { VitalLensAPIHandler } from '../methods/VitalLensAPIHandler';
import { BufferManager } from '../processing/BufferManager';
import { IFrameIterator } from '../types/IFrameIterator';
import { IStreamProcessor } from '../types/IStreamProcessor';
import { StreamProcessor } from '../processing/StreamProcessor.browser';
import faceDetectionWorkerDataURI from '../../dist/faceDetection.worker.browser.bundle.js';
import { IFFmpegWrapper } from '../types/IFFmpegWrapper';
import FFmpegWrapper from '../utils/FFmpegWrapper.browser';
import {
  IFaceDetectionWorker,
  DetectorHooks,
} from '../types/IFaceDetectionWorker';
import { FaceDetectionWorker } from '../ssd/FaceDetectionWorker.browser';
import { createWorkerBlobURL } from '../utils/workerOps';
import {
  FFMPEG_CORE_URL,
  FFMPEG_WASM_URL,
} from '../utils/FFmpegAssets.browser';

export class VitalLensController extends VitalLensControllerBase {
  protected createRestClient(apiKey: string, proxyUrl?: string): IRestClient {
    return new RestClient(apiKey, proxyUrl);
  }
  protected createFFmpegWrapper(): IFFmpegWrapper {
    return new FFmpegWrapper(FFMPEG_CORE_URL, FFMPEG_WASM_URL);
  }
  protected createFaceDetectionWorker(): IFaceDetectionWorker {
    const blobURL = createWorkerBlobURL(faceDetectionWorkerDataURI);
    const worker = new Worker(blobURL, { type: 'module' });

    let baseURL = window.location.href;
    try {
      // Bundlers may replace import.meta.url with a meaningless file:// URL.
      if (
        import.meta.url &&
        (!import.meta.url.startsWith('file:') ||
          window.location.protocol === 'file:')
      ) {
        baseURL = import.meta.url;
      }
    } catch {
      /* ignore */
    }

    worker.postMessage({
      type: 'init',
      baseURL,
      coreURL: FFMPEG_CORE_URL,
      wasmURL: FFMPEG_WASM_URL,
    });

    return new FaceDetectionWorker(worker);
  }
  protected createStreamProcessor(
    options: VitalLensOptions,
    getConfig: () => MethodConfig,
    frameIterator: IFrameIterator,
    bufferManager: BufferManager,
    faceDetectionWorker: IFaceDetectionWorker | null,
    methodHandler: VitalLensAPIHandler,
    onPredict: (result: VitalLensResult) => Promise<void>,
    onNoFace: () => Promise<void>,
    onStreamReset: () => Promise<void>,
    onFaceDetected?: (
      face: {
        coordinates: [number, number, number, number];
        confidence: number;
      } | null
    ) => void,
    detectorHooks?: DetectorHooks
  ): IStreamProcessor {
    return new StreamProcessor(
      options,
      getConfig,
      frameIterator,
      bufferManager,
      faceDetectionWorker,
      methodHandler,
      onPredict,
      onNoFace,
      onStreamReset,
      onFaceDetected,
      detectorHooks
    );
  }
}
