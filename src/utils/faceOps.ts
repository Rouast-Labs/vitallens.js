import { MethodConfig, ROI } from '../types/core';
import { getCoreSync } from '../core/wasmProvider';

/**
 * Determines the ROI based on the specified roiMethod.
 * @param det - The face detection {x0, y0, x1, y1}.
 * @param methodConfig - Configuration object specifying the ROI method and options.
 * @param clipDims - Constraints {frameWidth, frameHeight}.
 * @param forceEvenDims - Whether to force even dimensions for the ROI.
 * @returns The computed ROI.
 */
export function getROIForMethod(
  det: ROI,
  methodConfig: MethodConfig,
  clipDims: { width: number; height: number },
  forceEvenDims: boolean = false
): ROI {
  const core = getCoreSync();

  const rect = {
    x: det.x0,
    y: det.y0,
    width: det.x1 - det.x0,
    height: det.y1 - det.y0,
  };

  let roiMethod = 'Face';
  if (methodConfig.roiMethod === 'forehead') roiMethod = 'Forehead';
  else if (methodConfig.roiMethod === 'upper_body') roiMethod = 'UpperBody';
  else if (methodConfig.roiMethod === 'upper_body_cropped')
    roiMethod = 'UpperBodyCropped';

  const resultRect = core.calculateRoi(
    rect,
    roiMethod,
    'Default',
    clipDims.width,
    clipDims.height,
    forceEvenDims
  );

  return {
    x0: resultRect.x,
    y0: resultRect.y,
    x1: resultRect.x + resultRect.width,
    y1: resultRect.y + resultRect.height,
    confidence: det.confidence,
  };
}

/**
 * Compute the representative ROI (closest to the mean ROI) with even width and height.
 * @param rois - Array of ROIs.
 * @returns The representative ROI closest to the mean ROI, with even width and height.
 */
export function getRepresentativeROI(rois: ROI[]): ROI {
  if (rois.length === 0) {
    throw new Error('The ROI array is empty.');
  }

  // Compute mean ROI
  const meanROI = rois.reduce(
    (acc, roi) => ({
      x0: acc.x0 + roi.x0 / rois.length,
      y0: acc.y0 + roi.y0 / rois.length,
      x1: acc.x1 + roi.x1 / rois.length,
      y1: acc.y1 + roi.y1 / rois.length,
    }),
    { x0: 0, y0: 0, x1: 0, y1: 0 }
  );

  // Find and return the ROI closest to the mean ROI
  const closestROI = rois.reduce(
    (closest, roi) => {
      const dist = Math.hypot(
        roi.x0 - meanROI.x0,
        roi.y0 - meanROI.y0,
        roi.x1 - meanROI.x1,
        roi.y1 - meanROI.y1
      );
      return dist < closest.distance ? { roi, distance: dist } : closest;
    },
    { roi: rois[0], distance: Infinity }
  ).roi;

  // Ensure width and height are even
  return {
    x0: closestROI.x0,
    y0: closestROI.y0,
    x1:
      (closestROI.x1 - closestROI.x0) % 2 != 0
        ? closestROI.x1 - 1
        : closestROI.x1,
    y1:
      (closestROI.y1 - closestROI.y0) % 2 != 0
        ? closestROI.y1 - 1
        : closestROI.y1,
  };
}

/**
 * Check whether an ROI is valid.
 * @param roi - The region of interest (ROI) represented as { x0, y0, x1, y1 }.
 * @returns True if the ROI is valid, else False
 */
export function checkROIValid(roi: ROI): boolean {
  return (
    roi.x0 >= 0 && roi.y0 >= 0 && roi.x1 - roi.x0 > 0 && roi.y1 - roi.y0 > 0
  );
}

export function getVitalMetadata(vitalId: string) {
  const core = getCoreSync();
  return core.getVitalInfo(vitalId);
}
