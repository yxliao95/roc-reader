/* Validate portable ROC Reader projects before replacing the current workspace. */
(function (root) {
  'use strict';
  function validate(data) {
    const fail = message => { throw new Error(message); };
    const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
    if (!data || data.format !== 'roc-reader-project' || data.version !== 1) fail('不是受支持的 ROC Reader 项目文件（需要版本 1）。');
    const projectName = data.projectName === undefined ? '默认工作1' : data.projectName;
    if (typeof projectName !== 'string' || !projectName.trim() || projectName.length > 80) fail('项目名称无效。');
    const image = data.image;
    if (!image || !Number.isInteger(image.width) || !Number.isInteger(image.height) || !number(image.width, 1, 30000) || !number(image.height, 1, 30000) || image.width * image.height > 50000000) fail('项目中的图片尺寸无效或过大。');
    if (typeof image.filename !== 'string' || !image.filename || image.filename.length > 4096) fail('项目图片名称无效。');
    if (typeof image.dataUrl !== 'string' || image.dataUrl.length > 300000000) fail('项目图片数据缺失或过大。');
    const comma = image.dataUrl.indexOf(','), prefix = image.dataUrl.slice(0, comma);
    if (!['data:image/png;base64', 'data:image/svg+xml;base64'].includes(prefix)) fail('项目必须内嵌 PNG 或 SVG 图片，不能使用外部图片链接。');
    const encoded = image.dataUrl.slice(comma + 1);
    if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail('项目图片编码损坏。');
    function position(p) {
      if (!p || !number(p.x, 0, image.width) || !number(p.y, 0, image.height)) fail('项目包含无效的原图坐标。');
      return { x: p.x, y: p.y };
    }
    const calibration = data.calibration;
    if (!calibration || calibration.method !== 'two_corners' || !['fpr', 'specificity'].includes(calibration.xAxisMeaning) || !Array.isArray(calibration.anchors) || calibration.anchors.length !== 2) fail('项目的校准信息无效。');
    const anchors = calibration.anchors.map(p => p === null ? null : position(p));
    const activeAnchor = calibration.activeAnchor ?? -1;
    if (![-1, 0, 1].includes(activeAnchor)) fail('项目的校准步骤无效。');
    if (!Array.isArray(data.points) || data.points.length > 20000) fail('项目选点列表无效或超过 20000 个点。');
    const ids = new Set();
    const points = data.points.map(p => {
      const point = position(p);
      if (!Number.isSafeInteger(p.id) || p.id < 1 || p.id > 1000000000 || ids.has(p.id)) fail('项目点编号无效或重复。');
      if (typeof p.label !== 'string' || p.label.length > 80) fail('项目曲线标签无效。');
      ids.add(p.id);
      // Stored results are reference values; always recompute from calibration and pixels on load.
      return { ...point, id: p.id, label: p.label };
    });
    const v = data.view || {}, scale = v.scale ?? 1, fit = v.fit ?? true, zoom = v.magnifierZoom ?? 8;
    if (!number(scale, .00001, 8) || typeof fit !== 'boolean' || ![4, 8, 12].includes(zoom)) fail('项目显示设置无效。');
    const snapEnabled = v.snapEnabled === undefined ? true : v.snapEnabled;
    if (typeof snapEnabled !== 'boolean') fail('项目吸附设置无效。');
    const scrollLeft = v.scrollLeft ?? 0, scrollTop = v.scrollTop ?? 0;
    if (!number(scrollLeft, 0, 1000000) || !number(scrollTop, 0, 1000000)) fail('项目滚动位置无效。');
    const selected = v.selected ?? null, curveLabel = v.curveLabel ?? '';
    if (selected !== null && !ids.has(selected)) fail('项目的当前选点不存在。');
    if (typeof curveLabel !== 'string' || curveLabel.length > 80) fail('项目当前标签无效。');
    // Older version-1 projects stored one optional `pinned` object.
    const sourceLenses = v.pinnedLenses === undefined ? (v.pinned == null ? [] : [{ ...v.pinned, id: 1 }]) : v.pinnedLenses;
    if (!Array.isArray(sourceLenses) || sourceLenses.length > 100) fail('项目固定镜列表无效或超过 100 个。');
    const lensIds = new Set();
    const pinnedLenses = sourceLenses.map(source => {
      const lens = position(source);
      if (!Number.isSafeInteger(source.id) || source.id < 1 || source.id > 1000000000 || lensIds.has(source.id)) fail('项目固定镜编号无效或重复。');
      lensIds.add(source.id); lens.id = source.id;
      for (const key of ['left', 'top', 'width', 'height']) {
        if (!number(source[key], 0, 100000)) fail('项目固定镜位置或大小无效。');
        lens[key] = source[key];
      }
      if (lens.width < 1 || lens.height < 1) fail('项目固定镜尺寸无效。');
      return lens;
    });
    return {
      projectName: projectName.trim(),
      image: { filename: image.filename, width: image.width, height: image.height, dataUrl: image.dataUrl },
      calibration: { method: 'two_corners', xAxisMeaning: calibration.xAxisMeaning, anchors, activeAnchor }, points,
      view: { scale, fit, scrollLeft, scrollTop, selected, curveLabel, magnifierZoom: zoom, snapEnabled, pinnedLenses }
    };
  }
  root.ROCProject = { validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ROCProject;
})(typeof globalThis !== 'undefined' ? globalThis : this);
