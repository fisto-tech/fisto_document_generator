import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import ColorPicker from './ColorPicker';
import {
  Save,
  Search,
  FileDown,
  FileText,
  Image as ImageIcon,
  CloudUpload,
  RotateCcw,
  Plus,
  List,
  Scissors,
  Trash2,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  FolderPlus,
  X,
  ArrowLeft,
  Undo2,
  Redo2,
  Upload,
  PenTool,
  Move,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { getTemplateById, DEFAULT_CUSTOMIZATION } from '../data/templates';
import certificateBg from '../assets/internship-certificate.png';
import {
  numberToIndianWords,
  calculateExperience,
  calculateIncrement,
  formatDate,
  formatCurrency,
} from '../utils/numberToWords';
import {
  generateProfessionalFilename,
  generatePDFBlob,
  generateImageBlob,
  downloadBlob,
} from '../utils/exportDocument';
import {
  ensureFistoFolderStructure,
  listDriveFolders,
  createDriveFolder,
  uploadFileToDrive,
  uploadToFistoDrive,
  TEMPLATE_TO_FOLDER_MAP,
} from '../utils/googleDrive';

function interpolate(text, fields) {
  if (!text) return '';
  const isMale = (fields.gender || '').toLowerCase() === 'male';
  const pronouns = {
    heShe: isMale ? 'he' : 'she',
    HeShe: isMale ? 'He' : 'She',
    hisHer: isMale ? 'his' : 'her',
    HisHer: isMale ? 'His' : 'Her',
    himHer: isMale ? 'him' : 'her',
    HimHer: isMale ? 'Him' : 'Her',
  };
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (key in pronouns) return pronouns[key];
    const val = fields[key];
    if (val === undefined || val === null || val === '') return `[${key}]`;
    if (key.toLowerCase().includes('date') && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return formatDate(val);
    }
    return val;
  });
}

function htmlToMarkdownText(el) {
  let out = '';
  el.childNodes.forEach((node) => {
    if (node.nodeType === 3) {
      out += node.textContent;
    } else if (node.nodeType === 1) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'br') {
        out += '\n';
      } else if (tag === 'strong' || tag === 'b') {
        out += `**${htmlToMarkdownText(node)}**`;
      } else if (tag === 'div' || tag === 'p') {
        if (out && !out.endsWith('\n')) out += '\n';
        out += htmlToMarkdownText(node);
      } else {
        out += htmlToMarkdownText(node);
      }
    }
  });
  return out;
}

function highlightText(str, query) {
  const q = (query || '').trim();
  if (!q) return str;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const chunks = String(str).split(regex);
  if (chunks.length === 1) return str;
  return chunks.map((chunk, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-yellow-200 text-slate-900 rounded-xs px-0.5">
        {chunk}
      </mark>
    ) : (
      chunk
    )
  );
}

function renderFormattedText(text, searchQuery = '') {
  const lines = String(text).split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {lineIdx > 0 && <br />}
        {parts.map((part, i) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={i}>{highlightText(part.slice(2, -2), searchQuery)}</strong>
          ) : (
            <React.Fragment key={i}>{highlightText(part, searchQuery)}</React.Fragment>
          )
        )}
      </React.Fragment>
    );
  });
}

export default function DocumentEditor({
  docState,
  setDocState,
  onBack,
  onSaveDraft,
  driveAuth,
  onNavigateDrive,
}) {
  const template = useMemo(() => getTemplateById(docState.templateId), [docState.templateId]);
  const previewRef = useRef(null);

  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);

  const [fieldSearch, setFieldSearch] = useState('');
  const [renderTick, setRenderTick] = useState(0);
  const [alignGuides, setAlignGuides] = useState({ v: null, h: null });
  const docStateRef = useRef(docState);
  useEffect(() => {
    docStateRef.current = docState;
  }, [docState]);

  const updateWithHistory = useCallback(
    (updater) => {
      const prev = docStateRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next !== prev) {
        docStateRef.current = next;
        setHistory((h) => [...h.slice(-39), prev]);
        setFuture([]);
        setDocState(next);
      }
    },
    [setDocState]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const current = docStateRef.current;
    const previous = history[history.length - 1];
    docStateRef.current = previous;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [current, ...f]);
    setDocState(previous);
  }, [history, setDocState]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const current = docStateRef.current;
    const next = future[0];
    docStateRef.current = next;
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h.slice(-39), current]);
    setDocState(next);
  }, [future, setDocState]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      if (
        target &&
        (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Move to Drive Modal state
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [driveFormat, setDriveFormat] = useState('pdf');
  const [driveFolders, setDriveFolders] = useState([]);
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadError, setUploadError] = useState('');

  // Signature state
  const [sigMode, setSigMode] = useState('upload'); // 'upload' | 'draw'
  const sigCanvasRef = useRef(null);
  const [isDrawingSig, setIsDrawingSig] = useState(false);
  const [draggingSig, setDraggingSig] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });
  const [activeBlockId, setActiveBlockId] = useState(null);
  const [draggingBlockId, setDraggingBlockId] = useState(null);
  const blockDragRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });
  const [resizingBlock, setResizingBlock] = useState(null); // { id, axis: 'x' | 'y', startPos, origSize }

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  const updateField = (key, value) => {
    updateWithHistory((prev) => {
      const nextFields = { ...prev.fields, [key]: value };

      // Auto-calculations
      if (prev.templateId === 'on-role-offer' && key === 'monthlySalary') {
        nextFields.salaryInWords = numberToIndianWords(value);
      }
      if (prev.templateId === 'experience-letter' && (key === 'joiningDate' || key === 'relievingDate')) {
        nextFields.totalExperience = calculateExperience(
          nextFields.joiningDate,
          nextFields.relievingDate
        );
      }
      if (prev.templateId === 'appraisal-letter' && (key === 'currentSalary' || key === 'revisedSalary')) {
        const calc = calculateIncrement(nextFields.currentSalary, nextFields.revisedSalary);
        nextFields.incrementAmount = String(calc.incrementAmount);
        nextFields.incrementPercentage = `${calc.incrementPercentage}%`;
        nextFields.revisedAnnualCTC = String(calc.revisedAnnualCTC);
      }

      return { ...prev, fields: nextFields };
    });
  };

  const updateCustomization = (key, value) => {
    updateWithHistory((prev) => ({
      ...prev,
      customization: { ...prev.customization, [key]: value },
    }));
  };

  const applyTextAlign = (align) => {
    if (activeBlockId) {
      updateWithHistory((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === activeBlockId ? { ...b, textAlign: align } : b)),
      }));
      return;
    }
    updateCustomization('textAlign', align);
  };

  const applyInlineOrGlobal = (command, key) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el = container.nodeType === 1 ? container : container.parentElement;
      if (el && el.closest('.a4-page')) {
        document.execCommand(command, false, null);
        return;
      }
    }
    updateCustomization(key, !c[key]);
  };

  const applyTextColor = (color) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el = container.nodeType === 1 ? container : container.parentElement;
      if (el && el.closest('.a4-page')) {
        document.execCommand('foreColor', false, color);
        return;
      }
    }
    updateCustomization('textColor', color);
  };

  const applyFontSize = (sizePt) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el = container.nodeType === 1 ? container : container.parentElement;
      if (el && el.closest('.a4-page')) {
        const span = document.createElement('span');
        span.style.fontSize = `${sizePt}pt`;
        try {
          range.surroundContents(span);
        } catch {
          const frag = range.extractContents();
          span.appendChild(frag);
          range.insertNode(span);
        }
        return;
      }
    }
    updateCustomization('fontSize', sizePt);
  };

  const updateBlockText = (blockId, text) => {
    let changed = false;
    updateWithHistory((prev) => {
      const existing = prev.blocks.find((b) => b.id === blockId);
      if (existing && interpolate(existing.text, prev.fields) === text) {
        return prev;
      }
      changed = true;
      return {
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, text } : b)),
      };
    });
    if (changed) {
      setRenderTick((t) => t + 1);
    }
  };

  const addBlock = (type) => {
    const newBlock = {
      id: `blk_${Date.now()}`,
      type,
      text:
        type === 'heading'
          ? 'NEW SECTION HEADING'
          : type === 'bullet'
          ? 'New bullet point item'
          : type === 'page-break'
          ? ''
          : 'Click to edit this new paragraph...',
    };
    updateWithHistory((prev) => ({ ...prev, blocks: [...prev.blocks, newBlock] }));
  };

  const deleteBlock = (blockId) => {
    updateWithHistory((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((b) => b.id !== blockId),
    }));
  };

  const onBlockDragStart = (e, block) => {
    e.preventDefault();
    setActiveBlockId(block.id);
    const curr = block.offset || { x: 0, y: 0 };
    blockDragRef.current = { x: e.clientX, y: e.clientY, origX: curr.x, origY: curr.y };
    setDraggingBlockId(block.id);
  };

  useEffect(() => {
    if (!draggingBlockId) return;
    const onMove = (e) => {
      const dx = e.clientX - blockDragRef.current.x;
      const dy = e.clientY - blockDragRef.current.y;
      let nextX = Math.round(blockDragRef.current.origX + dx);
      let nextY = Math.round(blockDragRef.current.origY + dy);

      const SNAP = 6;
      if (Math.abs(nextX) <= SNAP) nextX = 0;
      if (Math.abs(nextY) <= SNAP) nextY = 0;

      let vGuide = null;
      let hGuide = null;
      const draggedEl = document.querySelector(`[data-block-id="${draggingBlockId}"]`);
      const pageEl = draggedEl?.closest('.a4-page');
      if (draggedEl && pageEl) {
        const pageRect = pageEl.getBoundingClientRect();
        const elRect = draggedEl.getBoundingClientRect();
        const elCenter = elRect.left - pageRect.left + elRect.width / 2;
        const pageCenter = pageRect.width / 2;
        if (Math.abs(elCenter - pageCenter) <= SNAP) {
          vGuide = pageCenter;
        } else if (nextX === 0) {
          vGuide = elRect.left - pageRect.left;
        }
        if (nextY === 0) {
          hGuide = elRect.top - pageRect.top;
        }
      }
      setAlignGuides({ v: vGuide, h: hGuide });

      setDocState((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === draggingBlockId ? { ...b, offset: { x: nextX, y: nextY } } : b
        ),
      }));
    };
    const onUp = () => {
      setDraggingBlockId(null);
      setAlignGuides({ v: null, h: null });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingBlockId, setDocState]);

  const onBlockResizeStart = (e, block, edge) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget.parentElement;
    const origSize =
      edge === 'left' || edge === 'right'
        ? el.offsetWidth
        : edge === 'top'
        ? block.paddingTop || 0
        : el.offsetHeight;
    const origOffset = block.offset || { x: 0, y: 0 };
    setResizingBlock({
      id: block.id,
      edge,
      startPos: edge === 'left' || edge === 'right' ? e.clientX : e.clientY,
      origSize,
      origOffset,
    });
  };

  useEffect(() => {
    if (!resizingBlock) return;
    const onMove = (e) => {
      const { id, edge, startPos, origSize, origOffset } = resizingBlock;
      const currentPos = edge === 'left' || edge === 'right' ? e.clientX : e.clientY;
      const rawDelta = currentPos - startPos;
      const isStartEdge = edge === 'left' || edge === 'top';
      const sizeDelta = isStartEdge ? -rawDelta : rawDelta;
      const minVal = edge === 'top' ? 0 : 80;
      const newSize = Math.max(minVal, origSize + sizeDelta);
      const actualDelta = newSize - origSize;

      setDocState((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => {
          if (b.id !== id) return b;
          if (edge === 'left') {
            return { ...b, width: newSize, offset: { ...origOffset, x: origOffset.x - actualDelta } };
          }
          if (edge === 'right') {
            return { ...b, width: newSize };
          }
          if (edge === 'top') {
            return { ...b, paddingTop: newSize, offset: { ...origOffset, y: origOffset.y - actualDelta } };
          }
          return { ...b, minHeight: newSize };
        }),
      }));
    };
    const onUp = () => setResizingBlock(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingBlock, setDocState]);

  const updateActiveBlockOffset = (axis, val) => {
    if (!activeBlockId) return;
    updateWithHistory((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === activeBlockId
          ? { ...b, offset: { ...(b.offset || { x: 0, y: 0 }), [axis]: val } }
          : b
      ),
    }));
  };

  const handleResetTemplate = () => {
    setDocState((prev) => ({
      ...prev,
      fields: { ...template.defaultFields },
      blocks: template.defaultBlocks.map((b) => ({ ...b })),
      headerText: template.headerText,
      footerText: template.footerText,
      signatureName: template.signatureName,
      signatureTitle: template.signatureTitle,
      signatureImage: null,
      signatureOffset: { x: 0, y: 0 },
      customization: { ...DEFAULT_CUSTOMIZATION },
    }));
    showToast('Template reset to default');
  };

  const handleSigUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateWithHistory((prev) => ({
        ...prev,
        signatureImage: reader.result,
        signatureOffset: prev.signatureOffset || { x: 0, y: 0 },
      }));
    };
    reader.readAsDataURL(file);
  };

  const startDrawSig = (e) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    setIsDrawingSig(true);
  };

  const drawSig = (e) => {
    if (!isDrawingSig) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endDrawSig = () => {
    if (!isDrawingSig) return;
    setIsDrawingSig(false);
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    updateWithHistory((prev) => ({
      ...prev,
      signatureImage: dataUrl,
      signatureOffset: prev.signatureOffset || { x: 0, y: 0 },
    }));
  };

  const clearDrawSig = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    updateWithHistory((prev) => ({ ...prev, signatureImage: null }));
  };

  const onSigMouseDown = (e) => {
    e.preventDefault();
    const curr = docState.signatureOffset || { x: 0, y: 0 };
    dragStartRef.current = { x: e.clientX, y: e.clientY, origX: curr.x, origY: curr.y };
    setDraggingSig(true);
  };

  useEffect(() => {
    if (!draggingSig) return;
    const onMove = (e) => {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setDocState((prev) => ({
        ...prev,
        signatureOffset: {
          x: dragStartRef.current.origX + dx,
          y: dragStartRef.current.origY + dy,
        },
      }));
    };
    const onUp = () => setDraggingSig(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSig, setDocState]);

  // Payslip calculations
  const payslipSummary = useMemo(() => {
    if (docState.templateId !== 'payslip') return null;
    const f = docState.fields;
    const n = (k) => Number(f[k]) || 0;
    const grossEarnings =
      n('basic') + n('da') + n('hra') + n('conveyance') + n('medicalAllowance') + n('incentive') + n('otherEarnings');
    const totalDeductions =
      n('leaveDeduction') + n('pf') + n('esi') + n('professionalTax') + n('otherDeductions');
    const netSalary = Math.max(0, grossEarnings - totalDeductions);
    return {
      grossEarnings,
      totalDeductions,
      netSalary,
      salaryInWords: numberToIndianWords(netSalary),
    };
  }, [docState.templateId, docState.fields]);

  // Split blocks into pages by 'page-break'
  const pages = useMemo(() => {
    if (docState.templateId === 'id-card') {
      return [docState.blocks.slice(0, 2), docState.blocks.slice(2)];
    }
    const result = [[]];
    for (const block of docState.blocks) {
      if (block.type === 'page-break') {
        result.push([]);
      } else {
        result[result.length - 1].push(block);
      }
    }
    return result;
  }, [docState.blocks]);

  // Export handlers
  const handleDownload = async (format) => {
    try {
      setExporting(true);
      const filename = generateProfessionalFilename(docState.templateId, docState.fields, format);
      let finalFilename = filename;
      let blob;
      if (format === 'pdf') {
        blob = await generatePDFBlob(previewRef.current);
      } else if (format === 'jpg') {
        const folderName = filename.replace(/\.jpg$/i, '');
        blob = await generateImageBlob(previewRef.current, folderName);
        if (blob.type === 'application/zip') {
          finalFilename = `${folderName}.zip`;
        }
      }
      downloadBlob(blob, finalFilename);
      showToast(`Downloaded ${finalFilename}`);
    } catch (err) {
      showToast(err.message || 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  // Open Move to Drive Modal
  const openDriveModal = async () => {
    setUploadResult(null);
    setUploadError('');
    setUploadProgress(0);
    setDriveModalOpen(true);

    if (driveAuth && driveAuth.accessToken && !driveAuth.expired) {
      try {
        const folders = await listDriveFolders(driveAuth.accessToken, 'root');
        setDriveFolders(folders);
      } catch {
        // ignore
      }
    }
  };

  const handleCreateFistoFolders = async () => {
    if (!driveAuth?.accessToken) return;
    try {
      setUploading(true);
      const { subFolders } = await ensureFistoFolderStructure(driveAuth.accessToken);
      const targetName = TEMPLATE_TO_FOLDER_MAP[docState.templateId];
      if (targetName && subFolders[targetName]) {
        setSelectedFolderId(subFolders[targetName].id);
      }
      const folders = await listDriveFolders(driveAuth.accessToken, 'root');
      setDriveFolders(folders);
      showToast('FIST-O HR Documents folder structure ready!');
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleCreateCustomFolder = async () => {
    if (!newFolderName.trim() || !driveAuth?.accessToken) return;
    try {
      const created = await createDriveFolder(driveAuth.accessToken, newFolderName.trim(), 'root');
      setDriveFolders((prev) => [...prev, created]);
      setSelectedFolderId(created.id);
      setNewFolderName('');
    } catch (err) {
      setUploadError(err.message);
    }
  };

  const handleUploadToDrive = async () => {
    try {
      setUploading(true);
      setUploadError('');
      setUploadProgress(10);

      let fileName = generateProfessionalFilename(docState.templateId, docState.fields, driveFormat);
      let blob;
      let mimeType = 'application/pdf';

      if (driveFormat === 'pdf') {
        blob = await generatePDFBlob(previewRef.current);
        mimeType = 'application/pdf';
      } else if (driveFormat === 'jpg') {
        const folderName = fileName.replace(/\.jpg$/i, '');
        blob = await generateImageBlob(previewRef.current, folderName);
        if (blob.type === 'application/zip') {
          fileName = `${folderName}.zip`;
          mimeType = 'application/zip';
        } else {
          mimeType = 'image/jpeg';
        }
      }

      if (driveAuth?.accessToken && !driveAuth.expired) {
        const res = await uploadFileToDrive(driveAuth.accessToken, {
          blob,
          fileName,
          mimeType,
          folderId: selectedFolderId || undefined,
          onProgress: (pct) => setUploadProgress(pct),
        });
        setUploadResult(res);
        showToast(`Uploaded ${res.name} to Google Drive!`);
      } else {
        const res = await uploadToFistoDrive({
          blob,
          fileName,
          onProgress: (pct) => setUploadProgress(pct),
        });
        setUploadResult(res);
        showToast(`Uploaded ${res.name} to ${res.folder_name || 'Fisto Drive'}!`);
      }
    } catch (err) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const c = docState.customization;
  const isCertificate = docState.templateId === 'internship-certificate';
  const isIdCard = docState.templateId === 'id-card';

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top Action Bar */}
      <div
        style={{ height: '3.2vw', padding: '0 1.2vw', gap: '0.8vw' }}
        className="bg-white border-b border-slate-200 flex items-center justify-between shrink-0"
      >
        <div className="flex items-center" style={{ gap: '0.6vw' }}>
          <button
            onClick={onBack}
            style={{ padding: '0.38vw 0.7vw', gap: '0.35vw', borderRadius: '0.4vw', fontSize: '0.76vw' }}
            className="flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer leading-none"
          >
            <ArrowLeft style={{ width: '0.88vw', height: '0.88vw' }} className="shrink-0" />
            <span className="leading-none">Back</span>
          </button>
          <input
            type="text"
            value={docState.title}
            onChange={(e) => setDocState((prev) => ({ ...prev, title: e.target.value }))}
            style={{ fontSize: '0.88vw', padding: '0.3vw 0.6vw', borderRadius: '0.35vw', width: '16vw' }}
            className="font-semibold text-slate-900 bg-slate-50 border border-slate-200 focus:border-blue-500 outline-none"
          />
          <div className="flex items-center" style={{ gap: '0.25vw' }}>
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo (Ctrl+Z)"
              style={{ padding: '0.35vw 0.5vw', borderRadius: '0.35vw' }}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Undo2 style={{ width: '0.88vw', height: '0.88vw' }} />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo (Ctrl+Y)"
              style={{ padding: '0.35vw 0.5vw', borderRadius: '0.35vw' }}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Redo2 style={{ width: '0.88vw', height: '0.88vw' }} />
            </button>
            <button
              onClick={handleResetTemplate}
              title="Reset to Default Template"
              style={{ padding: '0.35vw 0.6vw', gap: '0.25vw', borderRadius: '0.35vw', fontSize: '0.72vw' }}
              className="flex items-center bg-rose-50 hover:bg-rose-100 text-rose-600 font-medium cursor-pointer"
            >
              <RotateCcw style={{ width: '0.8vw', height: '0.8vw' }} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="flex items-center" style={{ gap: '0.45vw' }}>
          <button
            onClick={() => {
              onSaveDraft(docState);
              showToast('Draft saved to IndexedDB');
            }}
            style={{ padding: '0.38vw 0.7vw', gap: '0.35vw', borderRadius: '0.4vw', fontSize: '0.74vw' }}
            className="flex items-center bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium cursor-pointer"
          >
            <Save style={{ width: '0.85vw', height: '0.85vw' }} />
            <span>Save Draft</span>
          </button>

          <button
            disabled={exporting}
            onClick={() => handleDownload('pdf')}
            style={{ padding: '0.38vw 0.7vw', gap: '0.35vw', borderRadius: '0.4vw', fontSize: '0.74vw' }}
            className="flex items-center bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer disabled:opacity-50"
          >
            <FileDown style={{ width: '0.85vw', height: '0.85vw' }} />
            <span>PDF</span>
          </button>

          <button
            disabled={exporting}
            onClick={() => handleDownload('jpg')}
            style={{ padding: '0.38vw 0.7vw', gap: '0.35vw', borderRadius: '0.4vw', fontSize: '0.74vw' }}
            className="flex items-center bg-slate-700 hover:bg-slate-800 text-white font-medium cursor-pointer disabled:opacity-50"
          >
            <ImageIcon style={{ width: '0.85vw', height: '0.85vw' }} />
            <span>JPG</span>
          </button>

          <button
            onClick={openDriveModal}
            style={{ padding: '0.38vw 0.85vw', gap: '0.4vw', borderRadius: '0.4vw', fontSize: '0.74vw' }}
            className="flex items-center bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer shadow-sm"
          >
            <CloudUpload style={{ width: '0.9vw', height: '0.9vw' }} />
            <span>Move to Drive</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          style={{ top: '4.2vw', right: '1.5vw', padding: '0.6vw 1vw', borderRadius: '0.5vw', fontSize: '0.78vw' }}
          className={`fixed z-50 shadow-lg font-medium text-white ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Three-Panel Workspace */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT PANEL: Employee Details */}
        <div
          style={{ width: '20vw', padding: '1vw', gap: '0.75vw' }}
          className="bg-white border-r border-slate-200 flex flex-col overflow-y-auto shrink-0"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-[0.5vw]">
            <h2 style={{ fontSize: '0.85vw' }} className="font-bold text-slate-900">
              Employee Details
            </h2>
          </div>

          <div className="relative">
            <Search
              style={{ width: '0.85vw', height: '0.85vw', left: '0.55vw' }}
              className="absolute top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={fieldSearch}
              onChange={(e) => setFieldSearch(e.target.value)}
              placeholder="Search fields..."
              style={{ fontSize: '0.74vw', padding: '0.35vw 1.6vw 0.35vw 1.75vw', borderRadius: '0.35vw' }}
              className="w-full border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 outline-none text-slate-800 placeholder-slate-400"
            />
            {fieldSearch && (
              <button
                type="button"
                onClick={() => setFieldSearch('')}
                style={{ right: '0.45vw' }}
                className="absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X style={{ width: '0.8vw', height: '0.8vw' }} />
              </button>
            )}
          </div>

          <div style={{ gap: '0.65vw' }} className="flex flex-col">
            {(() => {
              const q = fieldSearch.trim().toLowerCase();
              const filtered = q
                ? template.fieldDefs.filter(
                    (f) =>
                      f.label.toLowerCase().includes(q) ||
                      String(docState.fields[f.key] || '')
                        .toLowerCase()
                        .includes(q)
                  )
                : template.fieldDefs;
              if (filtered.length === 0) {
                return (
                  <p style={{ fontSize: '0.74vw' }} className="text-slate-400 text-center py-4">
                    No matching fields
                  </p>
                );
              }
              return filtered.map((field) => (
              <div key={field.key} style={{ gap: '0.25vw' }} className="flex flex-col">
                <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                  {field.label}
                </label>
                {field.type === 'textarea' ? (
                  <textarea
                    rows={3}
                    value={docState.fields[field.key] || ''}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    style={{ fontSize: '0.76vw', padding: '0.4vw 0.55vw', borderRadius: '0.35vw' }}
                    className="border border-slate-200 focus:border-blue-500 outline-none bg-slate-50 focus:bg-white resize-none font-semibold text-slate-900"
                  />
                ) : field.type === 'select' ? (
                  <select
                    value={docState.fields[field.key] || ''}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    style={{ fontSize: '0.76vw', padding: '0.38vw 0.55vw', borderRadius: '0.35vw' }}
                    className="border border-slate-200 focus:border-blue-500 outline-none bg-slate-50 focus:bg-white font-semibold text-slate-900 cursor-pointer"
                  >
                    {(field.options || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={field.type}
                    readOnly={field.readonly}
                    value={docState.fields[field.key] || ''}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    style={{ fontSize: '0.76vw', padding: '0.38vw 0.55vw', borderRadius: '0.35vw' }}
                    className={`border border-slate-200 outline-none font-semibold ${
                      field.readonly
                        ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                        : 'bg-slate-50 focus:bg-white focus:border-blue-500 text-slate-900'
                    }`}
                  />
                )}
              </div>
              ));
            })()}
          </div>
        </div>

        {/* CENTER PANEL: Live A4 Document */}
        <div
          style={{ padding: '1.5vw' }}
          className="flex-1 bg-slate-200/80 overflow-y-auto flex flex-col items-center"
        >
          {/* A4 Pages */}
          <div
            ref={previewRef}
            className="a4-pages-container"
            style={isCertificate ? { zoom: 0.72 } : undefined}
          >
            {pages.map((pageBlocks, pageIdx) => (
              <div
                key={pageIdx}
                className="a4-page"
                style={
                  isCertificate
                    ? {
                        width: '297mm',
                        minHeight: '210mm',
                        height: '210mm',
                        backgroundColor: '#ffffff',
                        backgroundImage: `url(${certificateBg})`,
                        backgroundSize: '100% 100%',
                        backgroundRepeat: 'no-repeat',
                        backgroundPosition: 'center',
                        fontFamily: c.fontFamily,
                        color: '#111827',
                        padding: 0,
                        border: 'none',
                        position: 'relative',
                        overflow: 'hidden',
                      }
                    : isIdCard
                    ? {
                        width: '85.6mm',
                        minHeight: '54mm',
                        height: '54mm',
                        backgroundColor: '#ffffff',
                        fontFamily: c.fontFamily,
                        fontSize: '8.5pt',
                        color: c.textColor,
                        lineHeight: 1.35,
                        paddingTop: '4mm',
                        paddingBottom: '4mm',
                        paddingLeft: '5mm',
                        paddingRight: '5mm',
                        border: '1px solid #cbd5e1',
                        borderRadius: '3.5mm',
                        position: 'relative',
                        overflow: 'hidden',
                      }
                    : {
                        fontFamily: c.fontFamily,
                        fontSize: `${c.fontSize}pt`,
                        color: c.textColor,
                        lineHeight: c.lineHeight,
                        paddingTop: `${c.marginTop}mm`,
                        paddingBottom: '0mm',
                        paddingLeft: `${c.marginLeft}mm`,
                        paddingRight: `${c.marginRight}mm`,
                        border: 'none',
                      }
                }
              >
                {alignGuides.v !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${alignGuides.v}px`,
                      width: '1px',
                      backgroundColor: '#ec4899',
                      pointerEvents: 'none',
                      zIndex: 50,
                    }}
                  />
                )}
                {alignGuides.h !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: `${alignGuides.h}px`,
                      height: '1px',
                      backgroundColor: '#ec4899',
                      pointerEvents: 'none',
                      zIndex: 50,
                    }}
                  />
                )}
                {isCertificate ? (
                  (() => {
                    const fmtCertDate = (val) => {
                      if (!val) return '';
                      const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})$/);
                      return m ? `${m[3]}-${m[2]}-${m[1].slice(2)}` : val;
                    };
                    const internName = docState.fields.internName || 'PRIYA K';
                    const internId = docState.fields.internId || 'FSTINT0925';
                    const role = docState.fields.internshipRole || 'Junior Developer';
                    const start = fmtCertDate(docState.fields.startDate || '2025-07-30');
                    const end = fmtCertDate(docState.fields.endDate || '2025-10-31');
                    const duration = docState.fields.duration || '3 Months';
                    const issueDate = fmtCertDate(docState.fields.issueDate || '2025-10-31');
                    const internNameTitle = internName
                      .toLowerCase()
                      .replace(/\b\w/g, (ch) => ch.toUpperCase());

                    return (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          padding: '24mm 22mm 12mm',
                          boxSizing: 'border-box',
                          textAlign: 'center',
                        }}
                      >
                        {/* Top-Left Logo */}
                        <div style={{ position: 'absolute', top: '8mm', left: '16mm' }}>
                          <img
                            src="/fisto-logo.png"
                            alt="FIST-O TECH PVT LTD"
                            style={{ height: `${Math.max(62, c.logoSize)}px`, objectFit: 'contain' }}
                          />
                        </div>

                        {/* Certificate Title */}
                        <div style={{ marginTop: '2mm' }}>
                          <div
                            style={{
                              fontFamily: "'Times New Roman', Georgia, serif",
                              fontSize: '30pt',
                              fontWeight: 400,
                              letterSpacing: '2.5px',
                              color: '#111827',
                              lineHeight: 1.15,
                            }}
                          >
                            INTERNSHIP
                          </div>
                          <div
                            style={{
                              fontFamily: "'Times New Roman', Georgia, serif",
                              fontSize: '44pt',
                              fontWeight: 400,
                              letterSpacing: '3.5px',
                              color: '#111827',
                              lineHeight: 1.08,
                              marginTop: '4px',
                            }}
                          >
                            CERTIFICATE
                          </div>
                          <div
                            style={{
                              fontSize: '13pt',
                              color: '#4b5563',
                              marginTop: '10px',
                            }}
                          >
                            This is to certify that
                          </div>
                        </div>

                        {/* Intern Name & ID */}
                        <div style={{ marginTop: '42px' }}>
                          <div
                            style={{
                              fontSize: '25pt',
                              fontWeight: 400,
                              color: '#374151',
                              letterSpacing: '0.5px',
                              textTransform: 'uppercase',
                            }}
                          >
                            {internName}
                          </div>
                          <div
                            style={{
                              fontSize: '11pt',
                              color: '#4b5563',
                              marginTop: '2px',
                            }}
                          >
                            ({internId})
                          </div>
                        </div>

                        {/* Completion Details */}
                        <div
                          style={{
                            marginTop: '36px',
                            fontSize: '14pt',
                            lineHeight: 1.55,
                            color: '#374151',
                            maxWidth: '235mm',
                          }}
                        >
                          has successfully completed a <strong>{role}</strong> Internship at{' '}
                          <strong style={{ letterSpacing: '0.3px' }}>FISTO TECH PRIVATE LIMITED</strong>
                          <br />
                          from <strong>{start}</strong> to <strong>{end}</strong> &nbsp;a duration of {duration}.
                        </div>

                        {/* Performance & Appreciation */}
                        <div
                          style={{
                            marginTop: '30px',
                            fontSize: '11pt',
                            fontWeight: 600,
                            lineHeight: 1.6,
                            color: '#374151',
                            maxWidth: '225mm',
                          }}
                        >
                          The intern demonstrated a strong commitment to learning, actively engaging in real-time development challenges
                          <br />
                          and contributing to practical software solutions under the guidance of the team.
                        </div>

                        <div
                          style={{
                            marginTop: '20px',
                            fontSize: '10.5pt',
                            color: '#4b5563',
                          }}
                        >
                          We appreciate &nbsp;<strong style={{ color: '#374151' }}>{internNameTitle}</strong> contributions and we wish all the best in future endeavors.
                        </div>

                        {/* Bottom-Right Signature & Date */}
                        <div
                          style={{
                            position: 'absolute',
                            right: '26mm',
                            bottom: '10mm',
                            textAlign: 'center',
                            color: '#111827',
                          }}
                        >
                          {docState.signatureImage && (
                            <img
                              src={docState.signatureImage}
                              alt="Signature"
                              style={{ height: '42px', objectFit: 'contain', margin: '0 auto 2px' }}
                            />
                          )}
                          <div style={{ fontSize: '13.5pt', fontWeight: 500, letterSpacing: '0.5px' }}>
                            {docState.signatureName || 'MANAGER'}
                          </div>
                          <div style={{ fontSize: '12pt', marginTop: '2px' }}>
                            DATE : {issueDate}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                <>
                {/* Header */}
                <div>
                  {/* Top Lime-Green Bar */}
                  {!isCertificate && (
                    <div
                      style={{
                        height: '12px',
                        backgroundColor: '#a3c614',
                        marginTop: `-${c.marginTop}mm`,
                        marginLeft: `-${c.marginLeft}mm`,
                        marginRight: `-${c.marginRight}mm`,
                        marginBottom:
                          docState.templateId === 'experience-letter'
                            ? '90px'
                            : docState.templateId === 'internship-offer' || docState.templateId === 'relieving-letter'
                            ? '64px'
                            : '34px',
                      }}
                    />
                  )}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px',
                      marginBottom:
                        docState.templateId === 'experience-letter' ||
                        docState.templateId === 'internship-offer' ||
                        docState.templateId === 'relieving-letter'
                          ? '36px'
                          : '22px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                      <img
                        src="/fisto-logo.png"
                        alt="FIST-O TECH PVT LTD"
                        style={{ height: `${Math.max(48, c.logoSize)}px`, objectFit: 'contain' }}
                      />
                    </div>

                    {pageIdx === 0 && (docState.fields.referenceNumber || docState.fields.issueDate || docState.fields.offerDate || docState.fields.documentDate) && (
                      <div style={{ textAlign: 'right', color: '#000000' }}>
                        {docState.fields.referenceNumber && (
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => {
                              const raw = e.currentTarget.textContent.replace(/^REF:\s*/i, '').trim();
                              if (raw) updateField('referenceNumber', raw);
                            }}
                            className="outline-none focus:bg-blue-50 rounded px-1"
                            style={{ fontWeight: 700, fontSize: '13pt', lineHeight: 1.3 }}
                          >
                            REF: {docState.fields.referenceNumber}
                          </div>
                        )}
                        <div style={{ fontSize: '10.5pt', color: '#111827', marginTop: '2px' }}>
                          {formatDate(
                            docState.fields.documentDate ||
                              docState.fields.issueDate ||
                              docState.fields.offerDate
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Body Blocks */}
                  <div>
                    {pageBlocks.map((block) => {
                      if (docState.templateId === 'appraisal-letter' && (block.id === 'a7' || block.id === 'a8')) {
                        return null;
                      }
                      return (
                      <div
                        key={block.id}
                        data-block-id={block.id}
                        className="group relative"
                        style={{
                          marginTop:
                            docState.templateId === 'appraisal-letter' && block.id === 'a2'
                              ? '22px'
                              : undefined,
                          marginBottom:
                            docState.templateId === 'internship-offer' && block.id === 'i0'
                              ? '26px'
                              : docState.templateId === 'appraisal-letter' && block.id === 'a2'
                              ? '22px'
                              : `${c.paragraphSpacing}px`,
                          transform: block.offset ? `translate(${block.offset.x}px, ${block.offset.y}px)` : undefined,
                          width: block.width ? `${block.width}px` : undefined,
                          minHeight: block.minHeight ? `${block.minHeight}px` : undefined,
                        }}
                      >
                        {block.type === 'heading' ? (
                          <h2
                            key={`${block.id}-${renderTick}`}
                            contentEditable
                            suppressContentEditableWarning
                            onFocus={() => setActiveBlockId(block.id)}
                            onBlur={(e) => updateBlockText(block.id, htmlToMarkdownText(e.currentTarget))}
                            style={{
                              fontSize: '14.5pt',
                              fontWeight: 700,
                              textAlign: block.textAlign || 'center',
                              color: '#000000',
                              marginTop: '6px',
                              marginBottom: '28px',
                              textDecoration: docState.templateId === 'appraisal-letter' ? 'none' : 'underline',
                              textUnderlineOffset: '4px',
                            }}
                          >
                            {docState.templateId === 'experience-letter' && block.id === 'e6' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '155px 16px 1fr', rowGap: '2px' }}>
                                <span>{highlightText('Candidate Name', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.employeeName, fieldSearch)}</span>
                                <span>{highlightText('Work Position', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.designation, fieldSearch)}</span>
                                <span>{highlightText('Date of Joining', fieldSearch)}</span><span>:</span><span>{highlightText(formatDate(docState.fields.joiningDate), fieldSearch)}</span>
                                <span>{highlightText('Date of Relieving', fieldSearch)}</span><span>:</span><span>{highlightText(formatDate(docState.fields.relievingDate), fieldSearch)}</span>
                                <span>{highlightText('Experience', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.totalExperience, fieldSearch)}</span>
                              </div>
                            ) : docState.templateId === 'appraisal-letter' && block.id === 'a6' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '145px 16px 1fr', rowGap: '6px' }}>
                                <span>{highlightText('Current Salary', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.currentSalary}`, fieldSearch)}</span>
                                <span>{highlightText('Revised Salary', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.revisedSalary}`, fieldSearch)}</span>
                                <span>{highlightText('Revised CTC', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.revisedAnnualCTC}`, fieldSearch)}</span>
                              </div>
                            ) : docState.templateId === 'appraisal-letter' && (block.id === 'a7' || block.id === 'a8') ? null : (
                              renderFormattedText(interpolate(block.text, docState.fields), fieldSearch)
                            )}
                          </h2>
                        ) : block.type === 'bullet' ? (
                          <div key={`${block.id}-${renderTick}`} style={{ display: 'flex', gap: '8px', paddingLeft: '12px' }}>
                            <span>•</span>
                            <div
                              contentEditable
                              suppressContentEditableWarning
                              onFocus={() => setActiveBlockId(block.id)}
                              onBlur={(e) => updateBlockText(block.id, htmlToMarkdownText(e.currentTarget))}
                              style={{
                                flex: 1,
                                fontWeight: c.bold ? 700 : 400,
                                fontStyle: c.italic ? 'italic' : 'normal',
                                textDecoration: c.underline ? 'underline' : 'none',
                                textAlign: block.textAlign || c.textAlign,
                              }}
                            >
                              {docState.templateId === 'experience-letter' && block.id === 'e6' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '155px 16px 1fr', rowGap: '2px' }}>
                                <span>{highlightText('Candidate Name', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.employeeName, fieldSearch)}</span>
                                <span>{highlightText('Work Position', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.designation, fieldSearch)}</span>
                                <span>{highlightText('Date of Joining', fieldSearch)}</span><span>:</span><span>{highlightText(formatDate(docState.fields.joiningDate), fieldSearch)}</span>
                                <span>{highlightText('Date of Relieving', fieldSearch)}</span><span>:</span><span>{highlightText(formatDate(docState.fields.relievingDate), fieldSearch)}</span>
                                <span>{highlightText('Experience', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.totalExperience, fieldSearch)}</span>
                              </div>
                            ) : docState.templateId === 'appraisal-letter' && block.id === 'a6' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '145px 16px 1fr', rowGap: '6px' }}>
                                <span>{highlightText('Current Salary', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.currentSalary}`, fieldSearch)}</span>
                                <span>{highlightText('Revised Salary', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.revisedSalary}`, fieldSearch)}</span>
                                <span>{highlightText('Revised CTC', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.revisedAnnualCTC}`, fieldSearch)}</span>
                              </div>
                            ) : docState.templateId === 'appraisal-letter' && (block.id === 'a7' || block.id === 'a8') ? null : (
                              renderFormattedText(interpolate(block.text, docState.fields), fieldSearch)
                            )}
                            </div>
                          </div>
                        ) : (
                          <div key={`${block.id}-${renderTick}`}>
                          <p
                            contentEditable
                            suppressContentEditableWarning
                            onFocus={() => setActiveBlockId(block.id)}
                            onBlur={(e) => updateBlockText(block.id, htmlToMarkdownText(e.currentTarget))}
                            style={{
                              fontWeight: c.bold ? 700 : 400,
                              fontStyle: c.italic ? 'italic' : 'normal',
                              textDecoration: c.underline ? 'underline' : 'none',
                              textAlign: block.textAlign || (isCertificate ? 'center' : c.textAlign),
                              whiteSpace: 'pre-line',
                              maxWidth:
                                docState.templateId === 'relieving-letter' && block.id === 'r1b' && !block.width
                                  ? '310px'
                                  : undefined,
                              minHeight: block.minHeight ? `${block.minHeight}px` : undefined,
                              paddingTop: block.paddingTop ? `${block.paddingTop}px` : undefined,
                            }}
                          >
                            {docState.templateId === 'experience-letter' && block.id === 'e6' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '155px 16px 1fr', rowGap: '2px' }}>
                                <span>{highlightText('Candidate Name', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.employeeName, fieldSearch)}</span>
                                <span>{highlightText('Work Position', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.designation, fieldSearch)}</span>
                                <span>{highlightText('Date of Joining', fieldSearch)}</span><span>:</span><span>{highlightText(formatDate(docState.fields.joiningDate), fieldSearch)}</span>
                                <span>{highlightText('Date of Relieving', fieldSearch)}</span><span>:</span><span>{highlightText(formatDate(docState.fields.relievingDate), fieldSearch)}</span>
                                <span>{highlightText('Experience', fieldSearch)}</span><span>:</span><span>{highlightText(docState.fields.totalExperience, fieldSearch)}</span>
                              </div>
                            ) : docState.templateId === 'appraisal-letter' && block.id === 'a6' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '145px 16px 1fr', rowGap: '6px' }}>
                                <span>{highlightText('Current Salary', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.currentSalary}`, fieldSearch)}</span>
                                <span>{highlightText('Revised Salary', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.revisedSalary}`, fieldSearch)}</span>
                                <span>{highlightText('Revised CTC', fieldSearch)}</span><span>:</span><span>{highlightText(`Rs.${docState.fields.revisedAnnualCTC}`, fieldSearch)}</span>
                              </div>
                            ) : docState.templateId === 'appraisal-letter' && (block.id === 'a7' || block.id === 'a8') ? null : (
                              renderFormattedText(interpolate(block.text, docState.fields), fieldSearch)
                            )}
                          </p>
                          </div>
                        )}
                        <button
                          onMouseDown={(e) => onBlockDragStart(e, block)}
                          title="Drag to move"
                          className="opacity-0 group-hover:opacity-100 absolute -left-5 top-0.5 text-slate-400 hover:text-blue-600 cursor-move"
                        >
                          <Move size={13} />
                        </button>
                        <button
                          onClick={() => deleteBlock(block.id)}
                          title="Delete block"
                          className="opacity-0 group-hover:opacity-100 absolute -right-5 top-0 text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                        {activeBlockId === block.id && (
                          <>
                            <div
                              onMouseDown={(e) => onBlockResizeStart(e, block, 'left')}
                              title="Drag left border to resize width"
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: '-5px',
                                width: '10px',
                                height: '100%',
                                cursor: 'ew-resize',
                                zIndex: 10,
                              }}
                            />
                            <div
                              onMouseDown={(e) => onBlockResizeStart(e, block, 'right')}
                              title="Drag right border to resize width"
                              style={{
                                position: 'absolute',
                                top: 0,
                                right: '-5px',
                                width: '10px',
                                height: '100%',
                                cursor: 'ew-resize',
                                zIndex: 10,
                              }}
                            />
                            <div
                              onMouseDown={(e) => onBlockResizeStart(e, block, 'top')}
                              title="Drag top border to resize height"
                              style={{
                                position: 'absolute',
                                left: 0,
                                top: '-5px',
                                width: '100%',
                                height: '10px',
                                cursor: 'ns-resize',
                                zIndex: 10,
                              }}
                            />
                            <div
                              onMouseDown={(e) => onBlockResizeStart(e, block, 'bottom')}
                              title="Drag bottom border to resize height"
                              style={{
                                position: 'absolute',
                                left: 0,
                                bottom: '-5px',
                                width: '100%',
                                height: '10px',
                                cursor: 'ns-resize',
                                zIndex: 10,
                              }}
                            />
                          </>
                        )}
                      </div>
                      );
                    })}

                    {/* Payslip Table (only on Page 1 of Payslip) */}
                    {docState.templateId === 'payslip' && pageIdx === 0 && payslipSummary && (
                      <div style={{ marginTop: '16px', fontSize: '10.5pt', color: '#000000' }}>

                        {/* Top Right Green Net Pay Box + Paid/LOP Days */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
                          <div style={{ width: '220px' }}>
                            <div
                              style={{
                                backgroundColor: c.netPayBgColor || '#bbf7d0',
                                padding: '8px 12px',
                                borderBottom: '1.5px solid #000000',
                                textAlign: 'right',
                              }}
                            >
                              <div contentEditable suppressContentEditableWarning style={{ fontWeight: 700, fontSize: '11.5pt' }}>
                                Rs.{payslipSummary.grossEarnings.toFixed(2)}
                              </div>
                              <div contentEditable suppressContentEditableWarning style={{ fontSize: '9.5pt' }}>
                                Employee Net Pay
                              </div>
                            </div>
                            <div
                              style={{
                                padding: '8px 4px',
                                fontSize: '10pt',
                                lineHeight: 1.6,
                                display: 'grid',
                                gridTemplateColumns: '1fr 16px 45px',
                              }}
                            >
                              <span>Paid days</span><span>:</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('paidDays', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                                style={{ textAlign: 'right' }}
                              >
                                {docState.fields.paidDays}
                              </span>
                              <span>LOP days</span><span>:</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('lopDays', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                                style={{ textAlign: 'right' }}
                              >
                                {docState.fields.lopDays}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Employee Summary */}
                        <div style={{ marginBottom: '16px' }}>
                          <div style={{ fontWeight: 700, fontSize: '13.5pt', marginBottom: '6px' }}>
                            Employee Summary
                          </div>
                          <div style={{ lineHeight: 1.65, fontSize: '10.5pt', display: 'grid', gridTemplateColumns: '155px 16px 1fr' }}>
                            <span>Employee Name</span><span>:</span>
                            <span
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={(e) => updateField('employeeName', e.currentTarget.textContent.trim())}
                              className="outline-none focus:bg-blue-50 rounded px-0.5"
                              style={{ fontWeight: 700 }}
                            >
                              {docState.fields.employeeName}
                            </span>
                            <span>Employee ID</span><span>:</span>
                            <span
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={(e) => updateField('employeeId', e.currentTarget.textContent.trim())}
                              className="outline-none focus:bg-blue-50 rounded px-0.5"
                              style={{ fontWeight: 700 }}
                            >
                              {docState.fields.employeeId}
                            </span>
                            <span>Designation</span><span>:</span>
                            <span
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={(e) => updateField('designation', e.currentTarget.textContent.trim())}
                              className="outline-none focus:bg-blue-50 rounded px-0.5"
                              style={{ fontWeight: 700 }}
                            >
                              {docState.fields.designation}
                            </span>
                            <span>Pay Month</span><span>:</span>
                            <span
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={(e) => updateField('payMonth', e.currentTarget.textContent.trim())}
                              className="outline-none focus:bg-blue-50 rounded px-0.5"
                              style={{ fontWeight: 700 }}
                            >
                              {docState.fields.payMonth}
                            </span>
                          </div>
                        </div>

                        {/* Earnings & Deductions Bordered Box */}
                        <div
                          style={{
                            border: '1.5px solid #000000',
                            padding: '12px 16px',
                            marginBottom: '14px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: '24px',
                          }}
                        >
                          <div style={{ flex: 1, lineHeight: 1.7 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Basic</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('basic', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.basic || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>DA</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('da', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.da || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>HRA</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('hra', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.hra || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Conveyance allowance</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('conveyance', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.conveyance || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Medical allowance</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('medicalAllowance', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.medicalAllowance || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Incentive</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('incentive', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.incentive || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: '4px' }}>
                              <span>Gross Earnings</span>
                              <span>{payslipSummary.grossEarnings.toFixed(2)}</span>
                            </div>
                          </div>

                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', lineHeight: 1.7 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Leave Deduction</span>
                              <span
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => updateField('leaveDeduction', e.currentTarget.textContent.trim())}
                                className="outline-none focus:bg-blue-50 rounded px-0.5"
                              >
                                {Number(docState.fields.leaveDeduction || 0).toFixed(2)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                              <span>Total Deduction</span>
                              <span>{payslipSummary.totalDeductions.toFixed(2)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Net Salary Box */}
                        <div
                          style={{
                            backgroundColor: '#e0e0e0',
                            border: '1.5px solid #000000',
                            padding: '10px 16px',
                            marginBottom: '10px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '11.5pt' }}>CTC/Gross/Net Salary (INR)</div>
                            <div style={{ fontSize: '8.5pt' }}>Gross Earnings - Total Deduction</div>
                          </div>
                          <div style={{ fontWeight: 700, fontSize: '12.5pt' }}>
                            {payslipSummary.netSalary.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>

                        <div style={{ fontSize: '9.5pt', marginBottom: '22px' }}>
                          Salary Paid in words: {payslipSummary.salaryInWords}
                        </div>

                        <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '16pt', marginTop: '16px' }}>
                          Thank you !
                        </div>
                      </div>
                    )}
                  </div>
                  {/* Thank you + Signature right below body */}
                  {pageIdx === pages.length - 1 &&
                    docState.templateId !== 'internship-offer' &&
                    docState.templateId !== 'payslip' && (
                    <>
                      {docState.templateId === 'experience-letter' && (
                        <div
                          style={{
                            textAlign: 'center',
                            fontWeight: 700,
                            fontSize: '16pt',
                            color: '#111827',
                            marginTop: '24px',
                            marginBottom: '10px',
                          }}
                        >
                          Thank you
                        </div>
                      )}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent:
                            c.signatureAlign === 'left'
                              ? 'flex-start'
                              : c.signatureAlign === 'center'
                              ? 'center'
                              : 'flex-end',
                          marginTop: '10px',
                          marginBottom: docState.templateId === 'experience-letter' ? '45px' : '18px',
                        }}
                      >
                        <div style={{ textAlign: 'center', minWidth: '180px' }}>
                          {docState.templateId === 'appraisal-letter' && (
                            <div style={{ fontSize: '10.5pt', marginBottom: '6px', color: '#111827' }}>
                              Best Regards,
                            </div>
                          )}
                          <div
                            onMouseDown={docState.signatureImage ? onSigMouseDown : undefined}
                            title={docState.signatureImage ? 'Drag to move signature' : ''}
                            style={{
                              height: `${c.signatureSize}px`,
                              marginBottom: '4px',
                              display: 'flex',
                              alignItems: 'flex-end',
                              justifyContent: 'center',
                              fontStyle: 'italic',
                              color: '#1e3a8a',
                              fontSize: '10pt',
                              transform: `translate(${docState.signatureOffset?.x || 0}px, ${docState.signatureOffset?.y || 0}px)`,
                              cursor: docState.signatureImage ? 'move' : 'default',
                            }}
                          >
                            {docState.signatureImage ? (
                              <img
                                src={docState.signatureImage}
                                alt="Digital Signature"
                                style={{ maxHeight: `${c.signatureSize + 14}px`, objectFit: 'contain', pointerEvents: 'none' }}
                              />
                            ) : null}
                          </div>
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => {
                              const val = e.currentTarget.textContent.trim();
                              updateWithHistory((prev) => ({ ...prev, signatureName: val }));
                            }}
                            className="outline-none focus:bg-blue-50 rounded px-1"
                            style={{ fontWeight: 700, fontSize: '10.5pt', color: '#111827' }}
                          >
                            {docState.signatureName}
                          </div>
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => {
                              const val = e.currentTarget.innerText.trim();
                              updateWithHistory((prev) => ({ ...prev, signatureTitle: val }));
                            }}
                            className="outline-none focus:bg-blue-50 rounded px-1"
                            style={{ fontSize: '9.5pt', color: '#111827', whiteSpace: 'pre-line' }}
                          >
                            {docState.signatureTitle}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Footer */}
                <div>

                  <div
                    data-pdf-footer="true"
                    style={{
                      paddingTop: '8px',
                      fontSize: '8.5pt',
                      color: '#111827',
                      lineHeight: 1.4,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '11pt', marginBottom: '2px' }}>
                      FISTO TECH PRIVATE LIMITED
                    </div>
                    <div>11/12, Sundaram Brothers Layout, Ramanathapuram, Coimbatore, Tamil Nadu - 641045</div>
                    <div>
                      P : +91 99944 25147,+91 7530025147 &nbsp; E :{' '}
                      <span style={{ textDecoration: 'underline' }}>info@fist-o.com</span> &nbsp;&nbsp; W :{' '}
                      <span style={{ textDecoration: 'underline' }}>www.fist-o.com</span>
                    </div>
                  </div>
                  <div
                    style={{
                      height: '12px',
                      backgroundColor: '#a3c614',
                      marginTop: '10px',
                      marginLeft: `-${c.marginLeft}mm`,
                      marginRight: `-${c.marginRight}mm`,
                      marginBottom: '0px',
                    }}
                  />
                </div>
                </>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT PANEL: Document Customization */}
        <div
          style={{ width: '19vw', padding: '1vw', gap: '0.85vw' }}
          className="bg-white border-l border-slate-200 flex flex-col overflow-y-auto shrink-0"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-[0.5vw]">
            <h2 style={{ fontSize: '0.85vw' }} className="font-bold text-slate-900">
              Customization
            </h2>
          </div>

          {/* Font Size & Color */}
          <div style={{ gap: '0.6vw' }} className="grid grid-cols-2">
            <div style={{ gap: '0.25vw' }} className="flex flex-col">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                Font Size (pt)
              </label>
              <input
                type="number"
                min={8}
                max={24}
                value={c.fontSize}
                onChange={(e) => applyFontSize(Number(e.target.value))}
                style={{ fontSize: '0.76vw', padding: '0.35vw 0.5vw', borderRadius: '0.35vw' }}
                className="border border-slate-200 bg-slate-50 outline-none font-semibold text-slate-900"
              />
            </div>
            <div style={{ gap: '0.25vw' }} className="flex flex-col">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                Text Color
              </label>
              <ColorPicker color={c.textColor} onChange={applyTextColor} />
            </div>
          </div>

          {/* Bold / Italic / Underline */}
          <div style={{ gap: '0.4vw' }} className="flex items-center">
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyInlineOrGlobal('bold', 'bold')}
              style={{ padding: '0.4vw', borderRadius: '0.35vw' }}
              className={`flex-1 flex justify-center border cursor-pointer ${
                c.bold ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <Bold style={{ width: '0.85vw', height: '0.85vw' }} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyInlineOrGlobal('italic', 'italic')}
              style={{ padding: '0.4vw', borderRadius: '0.35vw' }}
              className={`flex-1 flex justify-center border cursor-pointer ${
                c.italic ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <Italic style={{ width: '0.85vw', height: '0.85vw' }} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyInlineOrGlobal('underline', 'underline')}
              style={{ padding: '0.4vw', borderRadius: '0.35vw' }}
              className={`flex-1 flex justify-center border cursor-pointer ${
                c.underline ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <Underline style={{ width: '0.85vw', height: '0.85vw' }} />
            </button>
          </div>

          {/* Text Alignment */}
          <div style={{ gap: '0.25vw' }} className="flex flex-col">
            <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
              Text Alignment
            </label>
            <div style={{ gap: '0.3vw' }} className="flex">
              {[
                { id: 'left', icon: AlignLeft },
                { id: 'center', icon: AlignCenter },
                { id: 'right', icon: AlignRight },
                { id: 'justify', icon: AlignJustify },
              ].map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyTextAlign(a.id)}
                    style={{ padding: '0.38vw', borderRadius: '0.35vw' }}
                    className={`flex-1 flex justify-center border cursor-pointer ${
                      (activeBlockId
                        ? docState.blocks.find((b) => b.id === activeBlockId)?.textAlign || c.textAlign
                        : c.textAlign) === a.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Icon style={{ width: '0.85vw', height: '0.85vw' }} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Line & Paragraph Spacing */}
          <div style={{ gap: '0.6vw' }} className="grid grid-cols-2">
            <div style={{ gap: '0.25vw' }} className="flex flex-col">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                Line Spacing
              </label>
              <input
                type="number"
                step="0.05"
                min={1}
                max={2.5}
                value={c.lineHeight}
                onChange={(e) => updateCustomization('lineHeight', Number(e.target.value))}
                style={{ fontSize: '0.76vw', padding: '0.35vw 0.5vw', borderRadius: '0.35vw' }}
                className="border border-slate-200 bg-slate-50 outline-none font-semibold text-slate-900"
              />
            </div>
            <div style={{ gap: '0.25vw' }} className="flex flex-col">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                Para Gap (px)
              </label>
              <input
                type="number"
                min={2}
                max={30}
                value={c.paragraphSpacing}
                onChange={(e) => updateCustomization('paragraphSpacing', Number(e.target.value))}
                style={{ fontSize: '0.76vw', padding: '0.35vw 0.5vw', borderRadius: '0.35vw' }}
                className="border border-slate-200 bg-slate-50 outline-none font-semibold text-slate-900"
              />
            </div>
          </div>

          {docState.templateId === 'payslip' && (
            <div style={{ gap: '0.25vw' }} className="flex flex-col">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                Net Pay Box Color
              </label>
              <ColorPicker
                color={c.netPayBgColor || '#bbf7d0'}
                onChange={(val) => updateCustomization('netPayBgColor', val)}
              />
            </div>
          )}

          {/* Add Content */}
          <div style={{ gap: '0.35vw', paddingTop: '0.5vw' }} className="flex flex-col border-t border-slate-100">
            <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
              Add Content
            </label>
            <div style={{ gap: '0.35vw' }} className="grid grid-cols-3">
              <button
                type="button"
                onClick={() => addBlock('paragraph')}
                style={{ padding: '0.35vw', borderRadius: '0.35vw', fontSize: '0.7vw' }}
                className="bg-slate-50 hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 cursor-pointer"
              >
                + Text
              </button>
              <button
                type="button"
                onClick={() => addBlock('heading')}
                style={{ padding: '0.35vw', borderRadius: '0.35vw', fontSize: '0.7vw' }}
                className="bg-slate-50 hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 cursor-pointer"
              >
                + Heading
              </button>
              <button
                type="button"
                onClick={() => addBlock('bullet')}
                style={{ padding: '0.35vw', borderRadius: '0.35vw', fontSize: '0.7vw' }}
                className="bg-slate-50 hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 cursor-pointer"
              >
                + Bullet
              </button>
            </div>
          </div>

          {/* Move Selected Text (Drag X/Y) */}
          <div style={{ gap: '0.35vw', paddingTop: '0.5vw' }} className="flex flex-col border-t border-slate-100">
            <div className="flex items-center justify-between">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600 flex items-center">
                <Move style={{ width: '0.8vw', height: '0.8vw', marginRight: '0.3vw' }} />
                <span>Move Selected Text</span>
              </label>
              {activeBlockId && (
                <button
                  onClick={() =>
                    updateWithHistory((prev) => ({
                      ...prev,
                      blocks: prev.blocks.map((b) =>
                        b.id === activeBlockId ? { ...b, offset: { x: 0, y: 0 } } : b
                      ),
                    }))
                  }
                  style={{ fontSize: '0.68vw' }}
                  className="text-blue-600 hover:underline cursor-pointer"
                >
                  Reset Pos
                </button>
              )}
            </div>
            <div style={{ gap: '0.4vw' }} className="grid grid-cols-2">
              <div style={{ gap: '0.2vw' }} className="flex flex-col">
                <span style={{ fontSize: '0.68vw' }} className="text-slate-500">X (px)</span>
                <input
                  type="number"
                  disabled={!activeBlockId}
                  value={docState.blocks.find((b) => b.id === activeBlockId)?.offset?.x || 0}
                  onChange={(e) => updateActiveBlockOffset('x', Number(e.target.value))}
                  style={{ fontSize: '0.74vw', padding: '0.3vw 0.45vw', borderRadius: '0.35vw' }}
                  className="border border-slate-200 bg-slate-50 outline-none font-semibold disabled:opacity-40"
                />
              </div>
              <div style={{ gap: '0.2vw' }} className="flex flex-col">
                <span style={{ fontSize: '0.68vw' }} className="text-slate-500">Y (px)</span>
                <input
                  type="number"
                  disabled={!activeBlockId}
                  value={docState.blocks.find((b) => b.id === activeBlockId)?.offset?.y || 0}
                  onChange={(e) => updateActiveBlockOffset('y', Number(e.target.value))}
                  style={{ fontSize: '0.74vw', padding: '0.3vw 0.45vw', borderRadius: '0.35vw' }}
                  className="border border-slate-200 bg-slate-50 outline-none font-semibold disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          {/* Digital Signature (Upload or Digi Pen) */}
          {docState.templateId !== 'internship-offer' && docState.templateId !== 'payslip' && (
            <div style={{ gap: '0.4vw', paddingTop: '0.5vw' }} className="flex flex-col border-t border-slate-100">
              <label style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-600">
                Digital Signature
              </label>
              <div style={{ gap: '0.35vw' }} className="flex">
                <button
                  onClick={() => setSigMode('upload')}
                  style={{ padding: '0.35vw', borderRadius: '0.35vw', fontSize: '0.72vw', gap: '0.25vw' }}
                  className={`flex-1 flex items-center justify-center border cursor-pointer ${
                    sigMode === 'upload' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Upload style={{ width: '0.8vw', height: '0.8vw' }} />
                  <span>Upload</span>
                </button>
                <button
                  onClick={() => setSigMode('draw')}
                  style={{ padding: '0.35vw', borderRadius: '0.35vw', fontSize: '0.72vw', gap: '0.25vw' }}
                  className={`flex-1 flex items-center justify-center border cursor-pointer ${
                    sigMode === 'draw' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <PenTool style={{ width: '0.8vw', height: '0.8vw' }} />
                  <span>Digi Pen</span>
                </button>
              </div>

              {sigMode === 'upload' ? (
                <label
                  style={{ padding: '0.45vw', borderRadius: '0.35vw', fontSize: '0.72vw' }}
                  className="border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-center text-slate-600 cursor-pointer"
                >
                  <span>Choose Signature Image</span>
                  <input type="file" accept="image/*" onChange={handleSigUpload} className="hidden" />
                </label>
              ) : (
                <div style={{ gap: '0.3vw' }} className="flex flex-col">
                  <canvas
                    ref={sigCanvasRef}
                    width={220}
                    height={80}
                    onMouseDown={startDrawSig}
                    onMouseMove={drawSig}
                    onMouseUp={endDrawSig}
                    onMouseLeave={endDrawSig}
                    style={{ borderRadius: '0.35vw' }}
                    className="w-full border border-slate-300 bg-white cursor-crosshair"
                  />
                  <button
                    onClick={clearDrawSig}
                    style={{ fontSize: '0.7vw', padding: '0.25vw' }}
                    className="text-rose-600 hover:underline text-right cursor-pointer"
                  >
                    Clear Signature
                  </button>
                </div>
              )}

              {docState.signatureImage && (
                <button
                  onClick={() => setDocState((prev) => ({ ...prev, signatureOffset: { x: 0, y: 0 } }))}
                  style={{ padding: '0.38vw 0.6vw', borderRadius: '0.35vw', fontSize: '0.72vw' }}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium border border-slate-200 cursor-pointer"
                >
                  Reset Position
                </button>
              )}
            </div>
          )}

        </div>
      </div>

      {/* Move to Drive Modal */}
      {driveModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center">
          <div
            style={{ width: '34vw', padding: '1.5vw', borderRadius: '0.8vw', gap: '1vw' }}
            className="bg-white shadow-xl flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 style={{ fontSize: '1.05vw' }} className="font-bold text-slate-900">
                Move Document to Google Drive
              </h3>
              <button
                onClick={() => setDriveModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X style={{ width: '1.1vw', height: '1.1vw' }} />
              </button>
            </div>

            <>
                <div style={{ gap: '0.35vw' }} className="flex flex-col">
                  <label style={{ fontSize: '0.76vw' }} className="font-semibold text-slate-700">
                    Export Format
                  </label>
                  <select
                    value={driveFormat}
                    onChange={(e) => setDriveFormat(e.target.value)}
                    style={{ fontSize: '0.8vw', padding: '0.45vw 0.6vw', borderRadius: '0.4vw' }}
                    className="border border-slate-200 bg-slate-50 outline-none"
                  >
                    <option value="pdf">PDF Document (.pdf)</option>
                    <option value="jpg">JPG Image (.jpg)</option>
                  </select>
                </div>

                <div style={{ gap: '0.35vw' }} className="flex flex-col">
                  <div className="flex items-center justify-between">
                    <label style={{ fontSize: '0.76vw' }} className="font-semibold text-slate-700">
                      Destination Folder
                    </label>
                    <button
                      onClick={handleCreateFistoFolders}
                      style={{ fontSize: '0.7vw' }}
                      className="text-blue-600 hover:underline font-medium cursor-pointer"
                    >
                      Auto-Setup FIST-O Folders
                    </button>
                  </div>
                  <select
                    value={selectedFolderId}
                    onChange={(e) => setSelectedFolderId(e.target.value)}
                    style={{ fontSize: '0.8vw', padding: '0.45vw 0.6vw', borderRadius: '0.4vw' }}
                    className="border border-slate-200 bg-slate-50 outline-none"
                  >
                    <option value="">My Drive (Root)</option>
                    {driveFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ gap: '0.4vw' }} className="flex items-center">
                  <input
                    type="text"
                    placeholder="Or create new folder..."
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    style={{ fontSize: '0.76vw', padding: '0.4vw 0.6vw', borderRadius: '0.4vw' }}
                    className="flex-1 border border-slate-200 outline-none"
                  />
                  <button
                    onClick={handleCreateCustomFolder}
                    style={{ padding: '0.4vw 0.7vw', borderRadius: '0.4vw', fontSize: '0.74vw', gap: '0.3vw' }}
                    className="flex items-center bg-slate-100 hover:bg-slate-200 font-medium cursor-pointer"
                  >
                    <FolderPlus style={{ width: '0.85vw', height: '0.85vw' }} />
                    <span>Create</span>
                  </button>
                </div>

                {uploading && (
                  <div style={{ gap: '0.3vw' }} className="flex flex-col">
                    <div className="w-full bg-slate-100 rounded-full overflow-hidden" style={{ height: '0.45vw' }}>
                      <div
                        className="bg-emerald-600 h-full transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <span style={{ fontSize: '0.72vw' }} className="text-slate-500">
                      Uploading... {uploadProgress}%
                    </span>
                  </div>
                )}

                {uploadError && (
                  <div style={{ fontSize: '0.76vw', padding: '0.5vw' }} className="bg-rose-50 text-rose-700 rounded">
                    {uploadError}
                  </div>
                )}

                {uploadResult && (
                  <div
                    style={{ padding: '0.75vw', borderRadius: '0.5vw', gap: '0.4vw' }}
                    className="bg-emerald-50 border border-emerald-200 flex flex-col"
                  >
                    <div className="flex items-center" style={{ gap: '0.4vw' }}>
                      <CheckCircle2 style={{ width: '1vw', height: '1vw' }} className="text-emerald-600" />
                      <span style={{ fontSize: '0.8vw' }} className="font-semibold text-emerald-900">
                        Uploaded: {uploadResult.name}
                      </span>
                    </div>
                    {uploadResult.webViewLink && (
                      <a
                        href={uploadResult.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: '0.76vw', gap: '0.3vw' }}
                        className="text-emerald-700 hover:underline font-medium flex items-center"
                      >
                        <span>Open in Google Drive</span>
                        <ExternalLink style={{ width: '0.8vw', height: '0.8vw' }} />
                      </a>
                    )}
                  </div>
                )}

                <div className="flex justify-end" style={{ gap: '0.6vw' }}>
                  <button
                    onClick={() => setDriveModalOpen(false)}
                    style={{ padding: '0.45vw 0.9vw', borderRadius: '0.4vw', fontSize: '0.78vw' }}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    disabled={uploading}
                    onClick={handleUploadToDrive}
                    style={{ padding: '0.45vw 1vw', borderRadius: '0.4vw', fontSize: '0.78vw', gap: '0.35vw' }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload style={{ width: '0.9vw', height: '0.9vw' }} />
                    <span>Upload Now</span>
                  </button>
                </div>
              </>
          </div>
        </div>
      )}
    </div>
  );
}

