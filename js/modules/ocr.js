import { preprocessImage } from './image-preprocessor.js';

// 比較原始／前處理圖片，以及德文／德文加繁中模型的辨識結果。
const TESSERACT_MODULE = '../../node_modules/tesseract.js/dist/tesseract.esm.min.js';
const MODELS = [
  { id: 'deu', label: 'deu（德文）', languages: ['deu'] },
  { id: 'deu-chi_tra', label: 'deu + chi_tra（德文＋繁中）', languages: ['deu', 'chi_tra'] },
];

export function initOcr(onAddText) {
  const fileInput = document.querySelector('#notes-file');
  const startButton = document.querySelector('#ocr-start');
  const addButton = document.querySelector('#ocr-add');
  const output = document.querySelector('#ocr-text');
  const status = document.querySelector('#ocr-status');
  const progress = document.querySelector('#ocr-progress');
  const resultsHost = document.querySelector('#ocr-results');
  const processedHost = document.querySelector('#ocr-processed-preview');
  const previewCanvas = document.querySelector('#ocr-canvas-preview');
  const controls = {
    contrast: document.querySelector('#ocr-contrast'),
    threshold: document.querySelector('#ocr-threshold'),
    scale: document.querySelector('#ocr-scale'),
    rotation: document.querySelector('#ocr-rotation'),
  };
  let currentFile = null;
  let requestNumber = 0;
  let recognizing = false;
  let selectedFilename = '';
  let candidateResults = [];
  let previewSequence = 0;

  function optionsFromControls() {
    return Object.fromEntries(Object.entries(controls).map(([key, input]) => [key, Number(input.value)]));
  }

  function clearResults() {
    candidateResults = [];
    resultsHost.replaceChildren();
    resultsHost.hidden = true;
    output.value = '';
    output.disabled = true;
    addButton.disabled = true;
    selectedFilename = '';
  }

  function finishRun() {
    recognizing = false;
    startButton.disabled = !currentFile || !['jpg', 'jpeg', 'png', 'webp'].includes(currentFile.name.split('.').pop().toLowerCase());
  }

  async function updatePreprocessedPreview() {
    const sequence = ++previewSequence;
    if (!currentFile || !['jpg', 'jpeg', 'png', 'webp'].includes(currentFile.name.split('.').pop().toLowerCase())) {
      processedHost.hidden = true;
      return;
    }
    try {
      const canvas = await preprocessImage(currentFile, optionsFromControls());
      if (sequence !== previewSequence || !currentFile) return;
      previewCanvas.width = canvas.width;
      previewCanvas.height = canvas.height;
      previewCanvas.getContext('2d').drawImage(canvas, 0, 0);
      processedHost.hidden = false;
    } catch (error) {
      if (sequence === previewSequence) {
        processedHost.hidden = true;
        status.textContent = `前處理失敗：${error?.message || '無法處理這張圖片。'}`;
      }
    }
  }

  function renderResults() {
    resultsHost.replaceChildren();
    candidateResults.forEach(candidate => {
      const card = document.createElement('article');
      card.className = 'ocr-result-card';
      const heading = document.createElement('div');
      heading.className = 'ocr-result-heading';
      const title = document.createElement('h3');
      title.textContent = candidate.title;
      heading.append(title);
      const details = document.createElement('p');
      details.textContent = candidate.error ? `辨識失敗：${candidate.error}` : `文字長度：${candidate.text.length} 字元`;
      const text = document.createElement('textarea');
      text.className = 'ocr-candidate-text';
      text.rows = 6;
      text.value = candidate.text || '';
      text.disabled = Boolean(candidate.error);
      text.setAttribute('aria-label', `${candidate.title}辨識結果`);
      text.addEventListener('input', () => { candidate.text = text.value; });
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'notes-secondary';
      choose.textContent = '採用這個結果';
      choose.disabled = Boolean(candidate.error || !candidate.text.trim());
      choose.addEventListener('click', () => {
        candidateResults.forEach(item => { item.selected = item === candidate; });
        output.value = candidate.text;
        output.disabled = false;
        addButton.disabled = !output.value.trim();
        selectedFilename = currentFile?.name || '';
        renderResults();
      });
      if (candidate.selected) card.classList.add('is-selected');
      card.append(heading, details, text, choose);
      resultsHost.append(card);
    });
    resultsHost.hidden = candidateResults.length === 0;
  }

  fileInput.addEventListener('change', () => {
    // 換圖時清除舊結果，並使尚未完成的辨識結果失效。
    requestNumber += 1;
    currentFile = fileInput.files?.[0] || null;
    clearResults();
    const extension = currentFile?.name.split('.').pop().toLowerCase();
    const supported = ['jpg', 'jpeg', 'png', 'webp'].includes(extension);
    startButton.disabled = !supported || recognizing;
    progress.hidden = true;
    progress.value = 0;
    if (!currentFile) status.textContent = '請選擇圖片開始辨識；PDF 暫不支援 OCR。';
    else if (!supported) status.textContent = '目前只支援 JPG、JPEG、PNG 與 WEBP 圖片 OCR。';
    else {
      status.textContent = '圖片已就緒；可調整前處理參數後比較辨識結果。';
      updatePreprocessedPreview();
    }
  });

  Object.entries(controls).forEach(([key, input]) => {
    input.addEventListener('input', () => {
      const outputLabel = document.querySelector(`#ocr-${key}-value`);
      const suffix = key === 'scale' ? '×' : key === 'rotation' ? '°' : '';
      outputLabel.value = `${input.value}${suffix}`;
      if (currentFile && !recognizing) updatePreprocessedPreview();
    });
  });

  startButton.addEventListener('click', async () => {
    if (!currentFile || recognizing) return;
    const fileForRequest = currentFile;
    const requestId = requestNumber;
    const processedOptions = optionsFromControls();
    recognizing = true;
    startButton.disabled = true;
    clearResults();
    let processedImage;
    try {
      processedImage = await preprocessImage(fileForRequest, processedOptions);
    } catch (error) {
      if (requestId === requestNumber) status.textContent = `前處理失敗：${error?.message || '無法處理圖片。'}`;
      finishRun();
      return;
    }
    if (requestId !== requestNumber) { finishRun(); return; }

    let tesseract;
    try {
      const module = await import(TESSERACT_MODULE);
      tesseract = module.default;
      if (typeof tesseract?.createWorker !== 'function') throw new Error('Tesseract.js ESM 模組沒有 createWorker。');
    } catch (error) {
      if (requestId === requestNumber) status.textContent = `OCR 模組載入失敗：${error?.message || '無法載入 Tesseract.js。'}`;
      finishRun();
      return;
    }
    if (requestId !== requestNumber) { finishRun(); return; }

    addButton.disabled = true;
    output.value = '';
    output.disabled = true;
    candidateResults = [];
    renderResults();
    progress.hidden = false;
    progress.value = 0;
    status.textContent = '開始比較 4 種圖片與語言組合…';
    const imageCases = [
      { id: 'original', label: '原始圖片', image: fileForRequest },
      { id: 'processed', label: '前處理圖片', image: processedImage },
    ];
    let completed = 0;

    try {
      for (const model of MODELS) {
        let worker = null;
        try {
          status.textContent = `載入 ${model.label} 模型…`;
          worker = await tesseract.createWorker(model.languages, 1, {
            logger: message => {
              if (requestId !== requestNumber) return;
              const part = Number.isFinite(message.progress) ? message.progress : 0;
              progress.value = Math.round(((completed + part) / 4) * 100);
              status.textContent = `${model.label}：${message.status || '正在辨識'} ${Math.round(part * 100)}%`;
            },
          });

          for (const imageCase of imageCases) {
            if (requestId !== requestNumber) return;
            status.textContent = `${model.label} · ${imageCase.label}：辨識中…`;
            try {
              const result = await worker.recognize(imageCase.image);
              candidateResults.push({
                id: `${model.id}-${imageCase.id}`,
                title: `${imageCase.label}／${model.label}`,
                text: result.data.text.trim(),
                error: '',
                selected: false,
              });
            } catch (error) {
              candidateResults.push({
                id: `${model.id}-${imageCase.id}`,
                title: `${imageCase.label}／${model.label}`,
                text: '',
                error: error?.message || '圖片辨識失敗',
                selected: false,
              });
            }
            completed += 1;
            progress.value = Math.round((completed / 4) * 100);
            renderResults();
          }
        } catch (error) {
          // 一種模型失敗時仍嘗試其餘組合，方便實際比較可用結果。
          for (const imageCase of imageCases) {
            const id = `${model.id}-${imageCase.id}`;
            if (!candidateResults.some(candidate => candidate.id === id)) {
              candidateResults.push({ id, title: `${imageCase.label}／${model.label}`, text: '', error: error?.message || '模型辨識失敗', selected: false });
              completed += 1;
            }
          }
          renderResults();
        } finally {
          if (worker) {
            try { await worker.terminate(); } catch { /* 每種模型完成後釋放 Worker */ }
          }
        }
      }
      if (requestId === requestNumber) {
        progress.value = 100;
        status.textContent = '比較完成。請檢查四種結果，選擇較合適的版本並自行修正。';
      }
    } catch (error) {
      if (requestId === requestNumber) status.textContent = `OCR 比較失敗：${error?.message || '無法辨識圖片。'}`;
    } finally {
      finishRun();
    }
  });

  output.addEventListener('input', () => { addButton.disabled = !output.value.trim(); });
  addButton.addEventListener('click', () => {
    const text = output.value.trim();
    if (!text || !selectedFilename) return;
    onAddText({ text, fileName: selectedFilename });
    output.value = '';
    output.disabled = true;
    addButton.disabled = true;
    status.textContent = '所選辨識結果已加入未分類筆記清單。';
  });
}
