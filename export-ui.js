'use strict';

const exportDialog = $('#payrollExport');
const exportStatus = $('#payrollExportStatus');
const exportOther = $('#payrollExportOther');
const exportSend = $('#payrollExportSend');
const sendChoices = $('#payrollSendChoices');
let exportRun = 0;

function shareableFiles(files) {
  return typeof navigator.share === 'function' && navigator.canShare?.({files});
}

function exportButton(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = label;
  button.onclick = action;
  return button;
}

async function sharePayrollFiles(files, current, fallback, followup = '') {
  try {
    await navigator.share({files});
    if (current()) exportStatus.textContent = '送信結果は共有先のアプリで確認してください。' + followup;
  } catch (error) {
    if (!current()) return;
    if (error.name === 'AbortError') {
      exportStatus.textContent = '共有をキャンセルしました。';
    } else {
      exportOther.open = true;
      exportStatus.textContent = fallback;
    }
  }
}

function showExportFile(file, label, preview, shareOne) {
  const item = document.createElement('li');
  if (preview) {
    const image = document.createElement('img');
    image.src = preview.data;
    image.alt = '';
    item.append(image);
  }
  const name = document.createElement('span');
  name.textContent = label;
  name.title = file.name;
  item.append(name);
  $('#payrollExportFiles').append(item);
  const actions = $('#payrollExportActions');
  if (shareOne && shareableFiles([file])) actions.append(exportButton(label + 'を共有', shareOne));
  actions.append(exportButton(label + 'を保存', () => download(file.name, file, file.type)));
}

function setupPayrollExport(title, context, sendLabel, selectable = false) {
  $('#payrollExportTitle').textContent = title;
  $('#payrollExportNotice').textContent = '';
  $('#payrollExportFiles').replaceChildren();
  $('#payrollExportActions').replaceChildren();
  $('#payrollExportZip').replaceChildren();
  $('#payrollExportPhotos').textContent = '';
  $('#payrollExportState').textContent = '';
  exportOther.hidden = true;
  exportOther.open = false;
  exportSend.disabled = true;
  exportSend.onclick = null;
  exportSend.textContent = sendLabel;
  exportStatus.textContent = '添付ファイルを準備しています…';
  $('#payrollExportContext').textContent = context;
  sendChoices.hidden = !selectable;
  sendChoices.onchange = null;
  sendChoices.disabled = false;
  $('#payrollExportFiles').hidden = selectable;
  if (!exportDialog.open) exportDialog.showModal();
}

async function openPayrollExport(forCompany, historical = null, {pdfOnly=false} = {}) {
  if (!state || (!historical && !payPeriod())) {
    $('#payrollExportNotice').textContent = '給与を作成してから出力してください。';
    return;
  }
  const run = ++exportRun;
  const key = historical ? null : payKey();
  const current = () => run === exportRun && exportDialog.open && (historical || payKey() === key);
  const payrollState = $('#payrollExportState');
  const photoStatus = $('#payrollExportPhotos');
  const zipActions = $('#payrollExportZip');
  const fallback = forCompany ?
    'まとめて共有できない場合は「その他の操作」からZIPをお使いください。' :
    'まとめて共有できない場合は「その他の操作」からファイルを保存し、手動で添付してください。';
  const title = historical ? '確定明細を再出力' : forCompany ? '管理会社へ送る' : 'パソコンへ送る';
  const context = historical ? historical.name+' / '+historical.month : employee().name+' / '+salaryMonth();
  setupPayrollExport(title,context,pdfOnly ? 'PDFを共有' : forCompany ? 'この内容で送る' : 'PDFとExcelを送る');

  try {
    await saveQueue;
    if (!current()) return;
    const period = PeriodCore.period(historical?.month ?? salaryMonth());
    const model = historical
      ? PayrollExport.model(historical.name, period, historical.snapshot, true, earningName, hm)
      : PayrollExport.model(employee().name, period, livePay(), Boolean(payPeriod().snapshot), earningName, hm);
    payrollState.textContent = model.status;
    const pdf = await PayrollExport.pdf(model);
    if (!current()) return;
    const attachments = [{file:pdf, label:'給与明細PDF'}];
    if (!pdfOnly && !forCompany) attachments.push({file:await PayrollExport.workbook(model), label:'給与明細Excel'});
    if (forCompany) {
      const missing = [];
      for (const slot of selectedPair().reverse()) {
        const isPrevious = slot.half === 'second';
        const date = slot.month + (isPrevious ? ' 16日〜月末' : ' 1〜15日');
        if (!slot.image) {
          missing.push(date);
          continue;
        }
        const file = PayrollExport.photo(slot, 'タイムカード_' + PayrollExport.filePart(model.name) + '_' + slot.month +
          (isPrevious ? '_16日-月末' : '_1-15日'));
        attachments.push({file, label:'タイムカード写真 ' + date, preview:slot.image});
      }
      if (missing.length) photoStatus.textContent = '写真未登録：' + missing.join('、');
    }
    if (!current()) return;

    const files = attachments.map(({file}) => file);
    attachments.forEach(({file, label, preview}) => showExportFile(file, label, preview));
    exportOther.hidden = false;
    if (pdfOnly) exportOther.open = true;
    if (shareableFiles(files)) {
      exportSend.onclick = () => {
        if (current()) return sharePayrollFiles(files, current, fallback, forCompany ? '添付が揃わない場合は「その他の操作」のZIPをお使いください。' : '');
      };
      exportSend.disabled = false;
      exportStatus.textContent = '';
    } else {
      exportOther.open = true;
      exportStatus.textContent = fallback;
    }

    if (forCompany) {
      try {
        const zip = await PayrollExport.archive(files, model.stem + '_管理会社用');
        if (!current()) return;
        if (shareableFiles([zip])) zipActions.append(exportButton('ZIPを送る', () =>
          sharePayrollFiles([zip], current, 'ZIPを共有できませんでした。書き出して手動で添付してください。')));
        zipActions.append(exportButton('ZIPを書き出す', () => download(zip.name, zip, zip.type)));
      } catch {
        if (current()) zipActions.append('ZIPを準備できませんでした。個別に書き出して添付できます。');
      }
    }
  } catch (error) {
    if (current()) exportStatus.textContent = '添付ファイルを準備できませんでした。' + error.message;
  }
}

function payrollPhotoAttachments(id, month, name) {
  const missing = [];
  const unreadable = [];
  const attachments = [];
  for (const slot of selectedPair(id,month).reverse()) {
    const first = slot.half === 'first';
    const date = slot.month + (first ? ' 1〜15日' : ' 16日〜月末');
    const bucket = state.months[id+':'+slot.month];
    const sources = new Set();
    // Older imports can link photos directly to attendance rows.
    for (const [day,row] of Object.entries(bucket?.rows ?? {})) {
      if ((Number(day)<=15) === first) {
        for (const source of row.sourceIds ?? []) sources.add(source);
      }
    }
    const images = slot.image ? [slot.image] : (bucket?.images ?? []).filter(image=>sources.has(image.id));
    if (!images.length) missing.push(date);
    images.forEach((image,index) => {
      const suffix = images.length>1 ? ' ('+(index+1)+')' : '';
      const stem = 'タイムカード_'+PayrollExport.filePart(name)+'_'+slot.month+
        (first ? '_1-15日' : '_16日-月末')+suffix;
      try {
        const file = PayrollExport.photo({...slot,image},stem);
        attachments.push({file,label:'タイムカード '+date+suffix});
      } catch {
        unreadable.push(date+suffix);
      }
    });
  }
  const notes = [];
  if (missing.length) notes.push('写真未登録：'+missing.join('、'));
  if (unreadable.length) notes.push('読み込めない写真：'+unreadable.join('、'));
  return {attachments, message:notes.join('。')};
}

function openPayrollSend({id, month, name, snapshot, revisionDate}) {
  const run = ++exportRun;
  const current = () => exportDialog.open && run === exportRun;
  const context = [name,month+'給与',revisionDate && revisionDate+'確定版'].filter(Boolean).join(' / ');
  setupPayrollExport('給与明細を送る',context,'送信する',true);
  const checks = [...sendChoices.querySelectorAll('input')];
  for (const check of checks) check.checked = check.value !== 'excel';
  const count = $('#payrollSendPhotoCount');
  count.textContent = '';
  const groups = new Map();
  let sharing = false;
  const fallback = '一括共有を開けません。以下の「その他の操作」から、選んだファイルを個別に共有・保存してください。';

  function update() {
    if (!current()) return;
    const selected = checks.filter(check=>check.checked);
    const pending = selected.some(check=>!groups.has(check.value));
    const errors = selected.map(check=>groups.get(check.value)?.error).filter(Boolean);
    const attachments = selected.flatMap(check=>groups.get(check.value)?.attachments ?? []);
    const files = attachments.map(({file})=>file);
    const batch = files.length && shareableFiles(files);
    $('#payrollExportFiles').replaceChildren();
    $('#payrollExportActions').replaceChildren();
    exportOther.hidden = !files.length;
    exportSend.disabled = sharing || pending || !!errors.length || !files.length;
    exportStatus.textContent = errors.join('。') || (pending ? '添付ファイルを準備しています…' :
      files.length ? '添付 '+files.length+'件' : '共有できるファイルを選択してください。');
    attachments.forEach(({file,label}) => showExportFile(file,label,null,() =>
      sharePayrollFiles([file],current,'ファイルを共有できません。保存して添付してください。')));
    exportSend.onclick = async () => {
      if (!current() || exportSend.disabled) return;
      if (!batch) {
        exportOther.open = true;
        exportStatus.textContent = fallback;
        return;
      }
      sharing = true;
      sendChoices.disabled = true;
      exportSend.disabled = true;
      try {
        await sharePayrollFiles(files,current,fallback,files.length>1
          ? ' 添付が揃わない場合は「その他の操作」から個別に共有できます。' : '');
      } finally {
        sharing = false;
        if (current()) {
          sendChoices.disabled = false;
          const message = exportStatus.textContent;
          update();
          exportStatus.textContent = message;
        }
      }
    };
  }
  sendChoices.onchange = update;

  async function prepare(key, label, create) {
    try {
      groups.set(key,{attachments:await create()});
    } catch {
      groups.set(key,{error:label+'を準備できませんでした。'});
    }
    update();
  }
  try {
    const model = PayrollExport.model(name,PeriodCore.period(month),snapshot,true,earningName,hm);
    $('#payrollExportState').textContent = model.status;
    const photos = payrollPhotoAttachments(id,month,name);
    count.textContent = photos.attachments.length ? photos.attachments.length+'枚' : '0枚';
    $('#payrollExportPhotos').textContent = photos.message;
    groups.set('photos',{attachments:photos.attachments});
    prepare('pdf','給与明細（PDF）',async () => [{file:await PayrollExport.pdf(model),label:'給与明細PDF'}]);
    prepare('excel','給与明細（Excel）',async () => [{file:await PayrollExport.workbook(model),label:'給与明細Excel'}]);
    update();
  } catch {
    exportStatus.textContent = '確定済みの明細を読み込めませんでした。';
  }
}

$('#exportPC12').onclick = () => openPayrollExport(false);
$('#exportCompany12').onclick = () => openPayrollExport(true);
$('#closePayrollExport').onclick = () => exportDialog.close();
exportDialog.addEventListener('close', () => {
  if (exportDialog.open) return;
  exportRun++;
  sendChoices.onchange = null;
  exportSend.onclick = null;
  $('#payrollExportFiles').replaceChildren();
  $('#payrollExportActions').replaceChildren();
  $('#payrollExportZip').replaceChildren();
});
