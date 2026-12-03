import tf from 'tfjs-provider';
import { Frame } from './Frame';
import { MethodConfig, ROI } from '../types/core';
import { mergeFrames } from '../utils/arrayOps';

/**
 * Resizes an image to size x size. Above 2x downscaling, averages boxes of source
 * pixels: bilinear to the next integer multiple of size, then average pooling.
 * @param image - The image tensor of shape [h, w, c].
 * @param size - The output height and width.
 * @returns The resized image tensor.
 */
export function downsample(image: tf.Tensor3D, size: number): tf.Tensor3D {
  const [h, w] = image.shape;
  if (h / size <= 2 || w / size <= 2) {
    return tf.image.resizeBilinear(image, [size, size]);
  }
  const kh = Math.ceil(h / size);
  const kw = Math.ceil(w / size);
  const upsampled = tf.image.resizeBilinear(image, [size * kh, size * kw]);
  return tf.avgPool(upsampled, [kh, kw], [kh, kw], 'valid');
}

/**
 * A buffer implementation for managing frames with specific preprocessing.
 */
export class FrameBuffer {
  private buffer: Map<number, Frame> = new Map(); // Frame data mapped by timestamp

  constructor(
    private roi: ROI,
    private methodConfig: MethodConfig
  ) {}

  /**
   * Get the current buffer size.
   * @returns The size of the buffer.
   */
  size(): number {
    return this.buffer.size;
  }

  /**
   * Adds a frame to the buffer.
   * @param frame - The frame to add.
   */
  async add(frame: Frame): Promise<void> {
    const processedFrame = await this.preprocess(frame, true);
    const frameTime = frame.getTimestamp()[0];
    this.buffer.set(frameTime, processedFrame);

    // Maintain the maximum buffer size
    while (this.buffer.size > this.methodConfig.maxWindowLength) {
      const oldestKey = Math.min(...this.buffer.keys());
      const oldestFrame = this.buffer.get(oldestKey);
      if (oldestFrame) oldestFrame.release();
      this.buffer.delete(oldestKey);
    }
  }

  /**
   * Consumes a specific number of frames from the buffer and retains a specific overlap count.
   */
  async consume(takeCount: number, keepCount: number): Promise<Frame | null> {
    const keys = Array.from(this.buffer.keys()).sort((a, b) => a - b);
    if (keys.length === 0) return null;

    const consumedKeys = keys.slice(0, takeCount);
    const retainKeys = consumedKeys.slice(-keepCount);

    const consumedFrames = consumedKeys.map((key) => this.buffer.get(key)!);

    return mergeFrames(consumedFrames).then((mergedFrame) => {
      for (const key of consumedKeys) {
        if (!retainKeys.includes(key)) {
          const frame = this.buffer.get(key);
          frame?.release();
          this.buffer.delete(key);
        }
      }
      return mergedFrame;
    });
  }

  /**
   * Clears the buffer.
   */
  clear(): void {
    for (const frame of this.buffer.values()) {
      frame.release();
    }
    this.buffer.clear();
  }

  /**
   * Preprocesses a frame by cropping and resizing it.
   * @param frame - The frame to preprocess.
   * @param keepTensor - Whether to keep the tensor in the resulting frame.
   * @returns The processed frame.
   */
  private async preprocess(
    frame: Frame,
    keepTensor: boolean = false
  ): Promise<Frame> {
    // Assert that the frame data is a 3D tensor
    const shape = frame.getShape();
    if (
      shape.length !== 3 ||
      shape[0] <= 0 ||
      shape[1] <= 0 ||
      shape[2] !== 3
    ) {
      throw new Error(
        `Frame data must be a 3D tensor. Received rank: ${shape.length}`
      );
    }

    const roi = this.roi;

    // Validate ROI dimensions
    if (
      !roi ||
      roi.x0 < 0 ||
      roi.y0 < 0 ||
      roi.x1 > shape[1] ||
      roi.y1 > shape[0] ||
      roi.x1 - roi.x0 <= 0 ||
      roi.y1 - roi.y0 <= 0
    ) {
      throw new Error(
        `ROI dimensions are out of bounds. Frame dimensions: [${shape[0]}, ${shape[1]}], ROI: ${JSON.stringify(roi)}`
      );
    }

    // Perform all operations in one tf.tidy block
    const processedFrame = tf.tidy(() => {
      // Get the tensor
      const tensor = frame.getTensor();
      // Crop the tensor based on the ROI
      const cropped = tf.slice(
        tensor,
        [roi.y0, roi.x0, 0], // Start point [y, x, channel]
        [roi.y1 - roi.y0, roi.x1 - roi.x0, shape[2] || 1] // Size [height, width, depth]
      );

      // Resize the cropped tensor if inputSize is specified
      const resized = this.methodConfig.inputSize
        ? downsample(cropped as tf.Tensor3D, this.methodConfig.inputSize)
        : cropped;

      // Create the new Frame from the processed tensor
      return resized;
    });

    const result = Frame.fromTensor(
      processedFrame,
      keepTensor,
      frame.getTimestamp(),
      [roi]
    );

    if (keepTensor) {
      // Keep processed frame tensor - need to release() appropriately!
      result.retain();
    } else {
      processedFrame.dispose();
    }

    return result;
  }
}
