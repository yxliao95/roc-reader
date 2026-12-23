/* Two-corner calibration of a complete, axis-aligned linear ROC plot. */
(function (root) {
  'use strict';
  function calibrate(anchors) {
    if (!Array.isArray(anchors) || anchors.length !== 2 || !anchors.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) return { error: '请依次标定左下角 (0,0) 和右上角 (1,1)。' };
    const [origin, upper] = anchors;
    const width = upper.x - origin.x, height = origin.y - upper.y;
    if (width <= 0 || height <= 0) return { error: '第二个点必须位于第一个点的右上方，请重新定位角点。' };
    if (width < 5 || height < 5) return { error: '坐标矩形过小，请选择完整坐标系的左下角和右上角。' };
    return { origin, upper, width, height };
  }
  function read(cal, point, meaning) {
    if (!cal || cal.error || !point) return null;
    const x = (point.x - cal.origin.x) / cal.width;
    const y = (cal.origin.y - point.y) / cal.height;
    const specificity = meaning === 'specificity' ? x : 1 - x;
    const valid = [x, y].every(n => Number.isFinite(n) && n >= -1e-9 && n <= 1 + 1e-9);
    const snap = n => Math.abs(n) < 1e-9 ? 0 : Math.abs(n - 1) < 1e-9 ? 1 : n;
    return { x: snap(x), sensitivity: snap(y), specificity: snap(specificity), fpr: snap(1 - specificity), valid };
  }
  root.ROCMath = { calibrate, read };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ROCMath;
})(typeof globalThis !== 'undefined' ? globalThis : this);
