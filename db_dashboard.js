// Minimal JS to bind UI to Flask endpoints under /dbDashboard-QA

const API_BASE = '/dbDashboard';
let chatHistory = [];
let activeChart = null;
const chartColors = [
    '#6c63ff', '#28a745', '#ffc107', '#dc3545', '#17a2b8', 
    '#fd7e14', '#6f42c1', '#20c997', '#e83e8c', '#6c757d'
];

function showLoading(elementId, message = 'Loading...') {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `<div class="status-message status-loading">
            <div class="loading-spinner"></div>
            <span>${message}</span>
        </div>`;
    }
}

function showError(elementId, message) {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `<div class="status-message status-error">
            <span>❌</span>
            <span>${message}</span>
        </div>`;
    }
}

function showSuccess(elementId, message) {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `<div class="status-message status-success">
            <span>✅</span>
            <span>${message}</span>
        </div>`;
    }
}

async function checkConnection() {
    showLoading('status-result', 'Checking connection...');
    try {
        const r = await fetch(`${API_BASE}/test-connection`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        if (data.connected) {
            showSuccess('status-result', `Connected! Buckets: ${data.buckets.join(', ')}`);
        } else {
            showError('status-result', `Connection failed: ${data.error || 'Unknown error'}`);
        }
    } catch (e) {
        showError('status-result', 'Network Error: ' + e.message);
    }
}

async function reconnect() {
    showLoading('status-result', 'Reconnecting...');
    try {
        const r = await fetch(`${API_BASE}/reconnect`, { method: 'POST' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        if (data.reconnected) {
            showSuccess('status-result', `Reconnected! Buckets: ${data.buckets.join(', ')}`);
        } else {
            showError('status-result', `Reconnection failed: ${data.error || 'Unknown error'}`);
        }
    } catch (e) {
        showError('status-result', 'Error: ' + e.message);
    }
}

async function getDocument() {
    const docId = document.getElementById('get-doc-id').value;
    const bucket = document.getElementById('get-bucket').value;
    if (!docId) { alert('Please enter document ID'); return; }
    showLoading('get-result', `Loading document "${docId}" from ${bucket}...`);
    try {
        const r = await fetch(`${API_BASE}/document/${bucket}/${encodeURIComponent(docId)}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        renderJSONViewer(data, 'get-result');
        window.__lastDocFetch = { document_id: docId, bucket };
    } catch (e) {
        showError('get-result', 'Error: ' + e.message);
    }
}

function randomReadableColor() {
    const colors = ['#6c63ff', '#28a745', '#ffc107', '#dc3545', '#17a2b8', '#fd7e14', '#6f42c1', '#20c997', '#e83e8c', '#6c757d'];
    return colors[Math.floor(Math.random() * colors.length)];
}

async function prepareQuickTest() {
    const last = window.__lastDocFetch;
    if (!last || !last.document_id || !last.bucket) { alert('Fetch a document first, then save it as Quick Test.'); return; }
    const defaultName = `${last.document_id} (${last.bucket})`;
    const name = prompt('Enter Quick Test button name:', defaultName);
    if (!name) return;
    const color = randomReadableColor();
    try {
        const resp = await fetch('/dbDashboard/handlers/quick-test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ button_name: name, bucket_name: last.bucket, document_id: last.document_id, color }) });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const item = await resp.json();
        addQuickTestButton(item);
        alert('Quick Test saved');
    } catch (e) { alert('Failed to save Quick Test'); }
}

function addQuickTestButton(item) {
    const bar = document.getElementById('quick-tests-bar');
    if (!bar) return;
    const btnWrap = document.createElement('div');
    btnWrap.className = 'chip';
    btnWrap.style.background = item.color || randomReadableColor();
    const label = document.createElement('span');
    label.className = 'chip-label';
    label.textContent = item['button name'] || 'Quick Test';
    btnWrap.onclick = async () => {
        // Load into the same Quick Tests section instead of Document Viewer
        try {
            showLoading('test-result', `Loading ${item['button name']}...`);
            const r = await fetch(`${API_BASE}/document/${item['bucket name']}/${encodeURIComponent(item['document id'])}`);
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const data = await r.json();
            renderJSONViewer(data, 'test-result');
        } catch (e) {
            showError('test-result', 'Error: ' + e.message);
        }
    };
    const del = document.createElement('div');
    del.className = 'chip-action';
    del.textContent = '🗑️';
    del.title = 'Delete';
    del.onclick = async (ev) => {
        ev.stopPropagation();
        if (!confirm('Delete this Quick Test button?')) return;
        try {
            const r = await fetch(`/dbDashboard/handlers/quick-test/${item.id}`, { method: 'DELETE' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            btnWrap.remove();
        } catch (e) { alert('Delete failed'); }
    };
    btnWrap.appendChild(label);
    const actions = document.createElement('div');
    actions.className = 'chip-actions';
    actions.appendChild(del);
    btnWrap.appendChild(actions);
    bar.appendChild(btnWrap);
}

async function loadHandlers() {
    try {
        const r = await fetch('/dbDashboard/handlers');
        if (!r.ok) return;
        const data = await r.json();
        (data['quick test button'] || []).forEach(addQuickTestButton);
        (data['query buttons'] || []).forEach(addQueryButtonToBar);
    } catch (e) {}
}

async function listAllBuckets() {
    showLoading('bucket-docs-result', 'Loading buckets...');
    try {
        const r = await fetch(`${API_BASE}/buckets`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        renderJSONViewer(data, 'bucket-docs-result');
    } catch (e) {
        showError('bucket-docs-result', 'Error: ' + e.message);
    }
}

async function listDocumentsInBucket() {
    const bucket = document.getElementById('bucket-for-docs').value;
    showLoading('bucket-docs-result', `Loading documents from ${bucket}...`);
    try {
        const r = await fetch(`${API_BASE}/documents/${bucket}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        renderJSONViewer(data, 'bucket-docs-result');
    } catch (e) {
        showError('bucket-docs-result', 'Error: ' + e.message);
    }
}

async function testKnowledgeBase() {
    showLoading('test-result', 'Loading HI_KnowledgeBase...');
    try {
        const r = await fetch(`${API_BASE}/test/knowledge-base`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        renderJSONViewer(await r.json(), 'test-result');
    } catch (e) {
        showError('test-result', 'Error: ' + e.message);
    }
}

async function testAgentDocument() {
    showLoading('test-result', 'Loading HI_Agents...');
    try {
        const r = await fetch(`${API_BASE}/test/agent-feedback`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        renderJSONViewer(await r.json(), 'test-result');
    } catch (e) {
        showError('test-result', 'Error: ' + e.message);
    }
}

async function showEnvironment() {
    showLoading('status-result', 'Loading environment information...');
    try {
        const r = await fetch(`${API_BASE}/environment`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const serverEnvInfo = await r.json();
        renderJSONViewer(serverEnvInfo, 'status-result');
    } catch (e) {
        showError('status-result', 'Error: ' + e.message);
    }
}

async function runQuery() {
    const q = document.getElementById('n1ql-query').value.trim();
    if (!q) { alert('Enter a SELECT query'); return; }
    if (!q.toUpperCase().startsWith('SELECT')) { alert('Only SELECT queries are allowed.'); return; }
    showLoading('query-result', 'Running query...');
    try {
        const r = await fetch(`${API_BASE}/query?q=${encodeURIComponent(q)}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        renderQueryResultWithVisualization(data, 'query-result');
        window.__lastQueryRan = true;
    } catch (e) {
        showError('query-result', 'Error: ' + e.message);
    }
}

function setExampleQuery(type) {
    const el = document.getElementById('n1ql-query');
    const examples = {
        basic: "SELECT META().id FROM `countryinfo` LIMIT 10",
        count: "SELECT COUNT(*) AS total_documents FROM `countryinfo`",
        stats: `SELECT SUM(CASE WHEN autoProcessed THEN 1 ELSE 0 END) AS processed_count,\nSUM(CASE WHEN NOT autoProcessed THEN 1 ELSE 0 END) AS unprocessed_count,\nCOUNT(*) AS total_count\nFROM \`phonebooks_shadow\` WHERE processedFrom = "agent" LIMIT 1000`,
        timeseries: `SELECT DATE_TRUNC_STR(crtime, 'hour') AS hour, COUNT(*) AS count\nFROM \`phonebooks_shadow\` WHERE crtime >= NOW_MILLIS() - (24 * 3600000)\nGROUP BY DATE_TRUNC_STR(crtime, 'hour') ORDER BY hour LIMIT 100`
    };
    el.value = examples[type] || examples.basic;
}

function addQueryButtonToBar(item) {
    const bar = document.getElementById('query-buttons-bar');
    if (!bar) return;
    const wrap = document.createElement('div');
    wrap.className = 'chip';
    wrap.style.background = item.color || randomReadableColor();
    const label = document.createElement('span');
    label.className = 'chip-label';
    label.textContent = item['button name'] || 'Query';
    wrap.onclick = (ev) => {
        if (ev.target && ev.target.classList && ev.target.classList.contains('chip-action')) return;
        document.getElementById('n1ql-query').value = item.query || '';
        // Do not auto-run; user will click Run Query
    };
    const edit = document.createElement('div');
    edit.className = 'chip-action';
    edit.textContent = '✏️';
    edit.title = 'Edit';
    edit.onclick = async (ev) => {
        ev.stopPropagation();
        const newName = prompt('Enter new button title:', item['button name'] || 'Query');
        if (newName === null) return;
        const newQuery = prompt('Update query (leave blank to keep current):', item.query || '');
        try {
            const resp = await fetch(`/dbDashboard/handlers/query/${item.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ button_name: newName, query: newQuery }) });
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            const updated = await resp.json();
            label.textContent = updated['button name'] || newName;
            item.query = updated.query;
        } catch (e) { alert('Update failed'); }
    };
    const del = document.createElement('div');
    del.className = 'chip-action';
    del.textContent = '🗑️';
    del.title = 'Delete';
    del.onclick = async (ev) => {
        ev.stopPropagation();
        if (!confirm('Delete this query button?')) return;
        try {
            const r = await fetch(`/dbDashboard/handlers/query/${item.id}`, { method: 'DELETE' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            wrap.remove();
        } catch (e) { alert('Delete failed'); }
    };
    wrap.appendChild(label);
    const actions = document.createElement('div');
    actions.className = 'chip-actions';
    actions.appendChild(edit);
    actions.appendChild(del);
    wrap.appendChild(actions);
    bar.appendChild(wrap);
}

async function saveCurrentQueryButton() {
    const q = document.getElementById('n1ql-query').value.trim();
    const name = prompt('Enter button title for this query:');
    if (!name) return;
    if (!window.__lastQueryRan) { alert('Please run the query once before saving.'); return; }
    const color = randomReadableColor();
    try {
        const resp = await fetch('/dbDashboard/handlers/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ button_name: name, query: q, color }) });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const item = await resp.json();
        addQueryButtonToBar(item);
        alert('Query button saved');
    } catch (e) { alert('Failed to save query button'); }
}

function toggleChatbot() {
    const chatbot = document.getElementById('chatbot');
    if (!chatbot) return;
    chatbot.classList.toggle('open');
}

function handleChatKeyPress(event) {
    if (event.key === 'Enter') { event.preventDefault(); sendChatMessage(); }
}

async function sendChatMessage() {
    const input = document.getElementById('chatbot-input');
    const message = (input.value || '').trim();
    if (!message) return;
    addChatMessage('user', message);
    input.value = '';
    const typingId = addChatMessage('assistant', '🤖 Thinking...');
    try {
        const r = await fetch(`${API_BASE}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, chat_history: chatHistory }) });
        const data = await r.json();
        document.getElementById(typingId)?.remove();
        addChatMessage('assistant', data.response || '');
        // Track minimal history for better context
        chatHistory.push({ user: message });
        chatHistory.push({ assistant: data.response || '' });
        if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
    } catch (e) {
        document.getElementById(typingId)?.remove();
        addChatMessage('assistant', '❌ Sorry, I encountered an error. Please try again.');
    }
}

function addChatMessage(role, content) {
    const messages = document.getElementById('chatbot-messages');
    const div = document.createElement('div');
    const id = 'msg-' + Date.now();
    div.id = id;
    div.className = `message ${role}`;
    div.innerHTML = String(content).replace(/\n/g, '<br>');
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return id;
}

// Lightweight JSON viewer (accepts container id or element)
function renderJSONViewer(data, containerRef) {
    const container = (typeof containerRef === 'string')
        ? document.getElementById(containerRef)
        : containerRef;
    if (!container) return;

    if (!data || typeof data !== 'object') {
        container.innerHTML = '<pre style="word-wrap: break-word; white-space: pre-wrap; padding: 15px; background: rgba(42, 42, 42, 0.8); border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.1); color: #e0e0e0;">' + escapeHtml(JSON.stringify(data, null, 2)) + '</pre>';
        return;
    }

    const viewer = document.createElement('div');
    viewer.className = 'json-viewer';
    viewer.style.cssText = `
        background: rgba(42, 42, 42, 0.8);
        border-radius: 12px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        padding: 20px;
        max-height: 600px;
        overflow-y: auto;
        font-family: 'Consolas', 'Monaco', monospace;
        font-size: 14px;
    `;

    const controls = document.createElement('div');
    controls.style.cssText = `
        display: flex; gap: 10px; margin-bottom: 15px; padding-bottom: 10px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    `;

    const collapseAllBtn = document.createElement('button');
    collapseAllBtn.textContent = '📦 Collapse All';
    collapseAllBtn.style.cssText = `
        background: #dc3545; color: white; border: none; padding: 8px 12px;
        border-radius: 6px; cursor: pointer; font-size: 12px; transition: all 0.3s ease;
    `;
    collapseAllBtn.onmouseover = () => collapseAllBtn.style.background = '#c82333';
    collapseAllBtn.onmouseout = () => collapseAllBtn.style.background = '#dc3545';
    collapseAllBtn.onclick = () => toggleAllItems(viewer, false);

    const expandAllBtn = document.createElement('button');
    expandAllBtn.textContent = '📂 Expand All';
    expandAllBtn.style.cssText = `
        background: #28a745; color: white; border: none; padding: 8px 12px;
        border-radius: 6px; cursor: pointer; font-size: 12px; transition: all 0.3s ease;
    `;
    expandAllBtn.onmouseover = () => expandAllBtn.style.background = '#218838';
    expandAllBtn.onmouseout = () => expandAllBtn.style.background = '#28a745';
    expandAllBtn.onclick = () => toggleAllItems(viewer, true);

    const collapseContentBtn = document.createElement('button');
    collapseContentBtn.textContent = '📋 Collapse Content Fields';
    collapseContentBtn.style.cssText = `
        background: #6c63ff; color: white; border: none; padding: 8px 12px;
        border-radius: 6px; cursor: pointer; font-size: 12px; transition: all 0.3s ease;
    `;
    collapseContentBtn.onmouseover = () => collapseContentBtn.style.background = '#5a52d5';
    collapseContentBtn.onmouseout = () => collapseContentBtn.style.background = '#6c63ff';
    collapseContentBtn.onclick = () => toggleContentFields(viewer, false);

    controls.appendChild(collapseAllBtn);
    controls.appendChild(expandAllBtn);
    controls.appendChild(collapseContentBtn);
    viewer.appendChild(controls);

    const jsonContent = document.createElement('div');
    jsonContent.className = 'json-content';
    createJSONItem('root', data, jsonContent, 0);
    viewer.appendChild(jsonContent);

    container.innerHTML = '';
    container.appendChild(viewer);
}

function createJSONItem(key, value, container, level = 0) {
    const item = document.createElement('div');
    item.className = 'json-item';
    item.style.cssText = `
        margin-left: ${level * 20}px;
        margin-bottom: 4px; line-height: 1.4;
    `;

    let valueType = typeof value;
    let valueCount = '';
    let shouldNest = false;

    if (Array.isArray(value)) {
        valueType = 'array';
        valueCount = `[${value.length} items]`;
        shouldNest = value.length > 0;
    } else if (value && typeof value === 'object') {
        valueType = 'object';
        const keys = Object.keys(value);
        valueCount = `{${keys.length} properties}`;
        shouldNest = keys.length > 0;
        if (key.toLowerCase() === 'content' && keys.length > 0) {
            shouldNest = true;
        }
    }

    if (shouldNest) {
        const header = document.createElement('div');
        header.className = 'json-header';
        header.style.cssText = `
            cursor: pointer; user-select: none; padding: 4px 8px;
            border-radius: 4px; transition: background-color 0.2s ease;
            display: flex; align-items: center; gap: 8px;
        `;
        header.onmouseover = () => header.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
        header.onmouseout = () => header.style.backgroundColor = 'transparent';

        const arrow = document.createElement('span');
        arrow.className = 'toggle-arrow';
        arrow.textContent = '▼';
        arrow.style.cssText = `transition: transform 0.2s ease; color: #6c63ff; font-size: 12px;`;

        const keySpan = document.createElement('span');
        keySpan.textContent = key;
        keySpan.style.cssText = `color: #ffc107; font-weight: bold;`;

        const typeSpan = document.createElement('span');
        typeSpan.textContent = `: ${valueType} ${valueCount}`;
        typeSpan.style.cssText = `color: #28a745; font-size: 12px;`;

        header.appendChild(arrow);
        header.appendChild(keySpan);
        header.appendChild(typeSpan);

        const content = document.createElement('div');
        content.className = 'json-content';
        content.style.cssText = `
            margin-left: 16px; border-left: 1px solid rgba(255, 255, 255, 0.2);
            padding-left: 12px; margin-top: 4px;
        `;

        if (Array.isArray(value)) {
            value.forEach((it, idx) => createJSONItem(`[${idx}]`, it, content, 0));
        } else {
            Object.entries(value).forEach(([k, v]) => createJSONItem(k, v, content, 0));
        }

        let isExpanded = true;
        header.onclick = () => {
            isExpanded = !isExpanded;
            content.style.display = isExpanded ? 'block' : 'none';
            arrow.style.transform = isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)';
        };

        if (key.toLowerCase() === 'content' && typeof value === 'object' && Object.keys(value).length > 10) {
            isExpanded = false;
            content.style.display = 'none';
            arrow.style.transform = 'rotate(-90deg)';
        }

        item.appendChild(header);
        item.appendChild(content);
    } else {
        const simpleItem = document.createElement('div');
        simpleItem.style.cssText = `padding: 2px 8px; display: flex; gap: 8px;`;
        const keySpan = document.createElement('span');
        keySpan.textContent = key + ':';
        keySpan.style.cssText = `color: #ffc107; font-weight: bold; min-width: 120px;`;
        const valueSpan = document.createElement('span');
        valueSpan.style.cssText = `color: #e0e0e0; word-break: break-word;`;
        if (value === null) {
            valueSpan.textContent = 'null'; valueSpan.style.color = '#6c757d';
        } else if (typeof value === 'boolean') {
            valueSpan.textContent = value.toString(); valueSpan.style.color = '#17a2b8';
        } else if (typeof value === 'number') {
            valueSpan.textContent = value.toString(); valueSpan.style.color = '#fd7e14';
        } else if (typeof value === 'string') {
            valueSpan.textContent = '"' + value + '"'; valueSpan.style.color = '#28a745';
        } else if (typeof value === 'object') {
            valueSpan.textContent = escapeHtml(JSON.stringify(value));
        } else {
            valueSpan.textContent = escapeHtml(JSON.stringify(value));
        }
        simpleItem.appendChild(keySpan);
        simpleItem.appendChild(valueSpan);
        item.appendChild(simpleItem);
    }
    container.appendChild(item);
}

function toggleAllItems(viewer, expand) {
    const headers = viewer.querySelectorAll('.json-header');
    headers.forEach(header => {
        const arrow = header.querySelector('.toggle-arrow');
        const content = header.parentElement.querySelector('.json-content');
        if (content && arrow) {
            content.style.display = expand ? 'block' : 'none';
            arrow.style.transform = expand ? 'rotate(0deg)' : 'rotate(-90deg)';
        }
    });
}

function toggleContentFields(viewer, expand) {
    const headers = viewer.querySelectorAll('.json-header');
    headers.forEach(header => {
        const keySpan = header.querySelector('span:nth-child(2)');
        if (keySpan && keySpan.textContent.toLowerCase() === 'content') {
            const arrow = header.querySelector('.toggle-arrow');
            const content = header.parentElement.querySelector('.json-content');
            if (content && arrow) {
                content.style.display = expand ? 'block' : 'none';
                arrow.style.transform = expand ? 'rotate(0deg)' : 'rotate(-90deg)';
            }
        }
    });
}

function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
}

function renderQueryResult(data, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const mainDiv = document.createElement('div');
    const successMsg = document.createElement('div');
    successMsg.className = 'status-message status-success';
    successMsg.innerHTML = `<span>✅</span><span>Query executed successfully! ${data.row_count || 0} rows returned</span>`;
    mainDiv.appendChild(successMsg);
    const raw = document.createElement('div');
    raw.style.marginTop = '12px';
    renderJSONViewer(data, raw.id = (containerId + '-raw'));
    mainDiv.appendChild(raw);
    container.innerHTML = '';
    container.appendChild(mainDiv);
}

function renderQueryResultWithVisualization(data, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const mainDiv = document.createElement('div');
    const successMsg = document.createElement('div');
    successMsg.className = 'status-message status-success';
    successMsg.innerHTML = `
        <span>✅</span>
        <span>Query executed successfully! ${data.row_count} rows returned</span>
    `;
    mainDiv.appendChild(successMsg);

    if (data.results && data.results.length > 0) {
        const chartData = analyzeDataForVisualization(data.results);
        if (chartData) {
            try {
                const chartContainer = createChartContainer(chartData);
                mainDiv.appendChild(chartContainer);
                setTimeout(() => { renderChart(chartData, chartData.defaultType); }, 50);
            } catch (e) { /* fail silently */ }
        }
    }

    const rawDataSection = createRawDataSection(data);
    mainDiv.appendChild(rawDataSection);


    container.innerHTML = '';
    container.appendChild(mainDiv);
}

function analyzeDataForVisualization(results) {
    if (!results || results.length === 0) return null;
    const firstRow = results[0];
    const keys = Object.keys(firstRow);
    const numericKeys = keys.filter(key => {
        const val = firstRow[key];
        return typeof val === 'number' || (typeof val === 'string' && !isNaN(parseFloat(val)));
    });
    const stringKeys = keys.filter(key => {
        const val = firstRow[key];
        return typeof val === 'string' && isNaN(parseFloat(val));
    });
    const booleanKeys = keys.filter(key => typeof firstRow[key] === 'boolean');
    const dateKeys = keys.filter(key => (/time|date|hour|day|created|updated|timestamp|crtime/i).test(key));

    if (booleanKeys.length > 0 && numericKeys.length > 0) {
        return {
            type: 'boolean_breakdown',
            data: results,
            booleanKey: booleanKeys[0],
            valueKey: numericKeys[0],
            defaultType: 'pie',
            title: `${booleanKeys[0].replace(/([A-Z])/g, ' $1').trim()} Analysis`,
            metadata: { hasTimestamp: dateKeys.length > 0, timestampField: dateKeys[0] }
        };
    }

    if (results.length > 1 && dateKeys.length > 0 && numericKeys.length > 0) {
        return {
            type: 'time_series',
            data: results,
            timeKey: dateKeys[0],
            valueKeys: numericKeys,
            defaultType: 'line',
            title: `${numericKeys[0]} Over Time`
        };
    }

    if (results.length <= 10 && numericKeys.length >= 1) {
        return {
            type: 'multi_row_metrics',
            data: results,
            numericKeys,
            stringKeys: stringKeys.concat(booleanKeys.map(k => k + ' (boolean)')),
            defaultType: 'bar',
            title: 'Data Breakdown'
        };
    }
    return null;
}

function createChartContainer(chartData) {
    const container = document.createElement('div');
    container.className = 'chart-container';
    const header = document.createElement('div');
    header.className = 'chart-header';
    const title = document.createElement('div');
    title.className = 'chart-title';
    title.textContent = `📊 ${chartData.title}`;
    const controls = document.createElement('div');
    controls.className = 'chart-controls';
    const chartTypes = getAvailableChartTypes(chartData.type);
    chartTypes.forEach(type => {
        const btn = document.createElement('button');
        btn.className = `chart-btn ${type === chartData.defaultType ? 'active' : ''}`;
        btn.textContent = getChartTypeLabel(type);
        btn.onclick = () => {
            controls.querySelectorAll('.chart-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderChart(chartData, type);
        };
        controls.appendChild(btn);
    });
    header.appendChild(title);
    header.appendChild(controls);
    const canvasContainer = document.createElement('div');
    canvasContainer.className = 'chart-canvas';
    const canvas = document.createElement('canvas');
    canvas.id = 'query-chart';
    canvas.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
    canvas.style.borderRadius = '10px';
    canvasContainer.appendChild(canvas);
    container.appendChild(header);
    container.appendChild(canvasContainer);
    return container;
}

function getAvailableChartTypes(dataType) {
    switch (dataType) {
        case 'single_row_metrics': return ['doughnut', 'pie', 'bar'];
        case 'time_series': return ['line', 'bar', 'area'];
        case 'categorical': return ['bar', 'pie', 'doughnut', 'line'];
        case 'simple_counts': return ['bar', 'pie', 'doughnut'];
        case 'boolean_breakdown': return ['pie', 'doughnut', 'bar'];
        case 'multi_row_metrics': return ['bar', 'pie', 'doughnut'];
        default: return ['bar'];
    }
}

function getChartTypeLabel(type) {
    const labels = { 'doughnut': '🍩 Donut', 'pie': '🥧 Pie', 'bar': '📊 Bar', 'line': '📈 Line', 'area': '📉 Area' };
    return labels[type] || type;
}

function renderChart(chartData, chartType) {
    const canvas = document.getElementById('query-chart');
    if (!canvas) return;
    if (activeChart) { activeChart.destroy(); activeChart = null; }
    const ctx = canvas.getContext('2d');
    let config;
    switch (chartData.type) {
        case 'boolean_breakdown': config = createBooleanBreakdownChart(chartData, chartType); break;
        case 'multi_row_metrics': config = createMultiRowMetricsChart(chartData, chartType); break;
        case 'single_row_metrics': config = createSingleRowChart(chartData, chartType); break;
        case 'time_series': config = createTimeSeriesChart(chartData, chartType); break;
        case 'categorical': config = createCategoricalChart(chartData, chartType); break;
        case 'simple_counts': config = createSimpleCountChart(chartData, chartType); break;
        default: return;
    }
    activeChart = new Chart(ctx, config);
}

function createSingleRowChart(chartData, chartType) {
    const labels = chartData.numericKeys.map(key => key.replace(/_/g, ' ').toUpperCase());
    const values = chartData.numericKeys.map(key => chartData.data[key]);
    if (chartType === 'bar') {
        return { type: 'bar', data: { labels, datasets: [{ label: 'Value', data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: chartColors.slice(0, values.length), borderWidth: 2 }] }, options: getChartOptions('bar') };
    } else {
        return { type: chartType, data: { labels, datasets: [{ data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: '#ffffff', borderWidth: 2 }] }, options: getChartOptions(chartType) };
    }
}

function createTimeSeriesChart(chartData, chartType) {
    const timeKey = chartData.timeKey;
    const valueKey = chartData.valueKeys[0];
    const data = chartData.data.map(row => ({ x: row[timeKey], y: row[valueKey] })).sort((a, b) => new Date(a.x) - new Date(b.x));
    return {
        type: chartType === 'area' ? 'line' : chartType,
        data: { datasets: [{ label: valueKey.replace(/_/g, ' ').toUpperCase(), data, borderColor: chartColors[0], backgroundColor: chartType === 'area' ? chartColors[0] + '20' : chartColors[0], borderWidth: 3, fill: chartType === 'area', tension: 0.4 }] },
        options: { ...getChartOptions(chartType), scales: { x: { type: 'time', grid: { color: 'rgba(255,255,255,0.1)' }, ticks: { color: '#e0e0e0' } }, y: { grid: { color: 'rgba(255,255,255,0.1)' }, ticks: { color: '#e0e0e0' } } } }
    };
}

function createCategoricalChart(chartData, chartType) {
    const categoryKey = chartData.categoryKey;
    const valueKey = chartData.valueKeys[0];
    const labels = chartData.data.map(row => row[categoryKey]);
    const values = chartData.data.map(row => row[valueKey]);
    if (chartType === 'pie' || chartType === 'doughnut') {
        return { type: chartType, data: { labels, datasets: [{ data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: '#ffffff', borderWidth: 2 }] }, options: getChartOptions(chartType) };
    } else {
        return { type: chartType, data: { labels, datasets: [{ label: valueKey.replace(/_/g, ' ').toUpperCase(), data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: chartColors[0], borderWidth: 2 }] }, options: getChartOptions(chartType) };
    }
}

function createSimpleCountChart(chartData, chartType) {
    const labelKey = chartData.labelKey;
    const valueKey = chartData.valueKey;
    const labels = chartData.data.map((row, index) => row[labelKey] !== undefined ? row[labelKey] : `Item ${index + 1}`);
    const values = chartData.data.map(row => row[valueKey]);
    if (chartType === 'pie' || chartType === 'doughnut') {
        return { type: chartType, data: { labels, datasets: [{ data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: '#ffffff', borderWidth: 2 }] }, options: getChartOptions(chartType) };
    } else {
        return { type: 'bar', data: { labels, datasets: [{ label: valueKey.replace(/_/g, ' ').toUpperCase(), data: values, backgroundColor: chartColors[0], borderColor: chartColors[0], borderWidth: 2 }] }, options: getChartOptions('bar') };
    }
}

function getChartOptions(chartType) {
    const base = { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#e0e0e0', font: { size: 14 }, padding: 20 }, position: 'bottom' }, tooltip: { backgroundColor: 'rgba(45,45,45,0.95)', titleColor: '#fff', bodyColor: '#e0e0e0', borderColor: 'rgba(255,255,255,0.2)', borderWidth: 1, cornerRadius: 8, displayColors: true, callbacks: { label: function(ctx) { const label = ctx.label || ''; const value = ctx.parsed || ctx.raw; const ds = ctx.dataset; if (ctx.chart.config.type === 'pie' || ctx.chart.config.type === 'doughnut') { const total = ds.data.reduce((a,b)=>a+b,0); const pct = ((value/total)*100).toFixed(1); return `${label}: ${value.toLocaleString()} (${pct}%)`; } return `${label}: ${value.toLocaleString()}`; } } }, datalabels: false }, animation: { animateRotate: true, animateScale: true, duration: 1000 } };
    if (chartType === 'bar' || chartType === 'line' || chartType === 'area') {
        base.scales = { x: { grid: { color: 'rgba(255,255,255,0.1)', drawBorder: false }, ticks: { color: '#e0e0e0', font: { size: 12 } } }, y: { grid: { color: 'rgba(255,255,255,0.1)', drawBorder: false }, ticks: { color: '#e0e0e0', font: { size: 12 }, callback: function(v){ return v.toLocaleString(); } } } };
    }
    return base;
}

function createRawDataSection(data) {
    const section = document.createElement('div');
    section.style.marginTop = '20px';
    const header = document.createElement('div');
    header.style.cssText = `display:flex;justify-content:space-between;align-items:center;padding:15px 20px;background:rgba(108,99,255,0.15);border-radius:10px 10px 0 0;border:1px solid rgba(108,99,255,0.4);cursor:pointer;transition:background-color 0.3s ease;`;
    header.innerHTML = `
        <span style="color:#6c63ff;font-weight:600;">📋 Raw Query Results (${data.row_count} rows) - <span style="font-size:0.9em;opacity:0.8;">Click to ${data.row_count <= 5 ? 'collapse' : 'expand'}</span></span>
        <span id="raw-data-toggle" style="color:#6c63ff;font-size:18px;">${data.row_count <= 5 ? '▲' : '▼'}</span>
    `;
    const content = document.createElement('div');
    content.id = 'raw-data-content';
    content.style.cssText = `border:1px solid rgba(108,99,255,0.4);border-top:none;border-radius:0 0 10px 10px;max-height:500px;overflow-y:auto;background:rgba(42,42,42,0.8);`;
    const summary = document.createElement('div');
    summary.style.cssText = `background:rgba(108,99,255,0.1);padding:15px 20px;border-bottom:1px solid rgba(108,99,255,0.2);font-family:'Inter',sans-serif;`;
    summary.innerHTML = createDataSummary(data);
    content.appendChild(summary);
    const jsonContainer = document.createElement('div');
    jsonContainer.style.padding = '20px';
    renderJSONViewer(data.results, jsonContainer);
    content.appendChild(jsonContainer);
    let isExpanded = data.row_count <= 5;
    content.style.display = isExpanded ? 'block' : 'none';
    header.onmouseover = () => header.style.backgroundColor = 'rgba(108,99,255,0.2)';
    header.onmouseout = () => header.style.backgroundColor = 'rgba(108,99,255,0.15)';
    header.onclick = () => {
        isExpanded = !isExpanded;
        content.style.display = isExpanded ? 'block' : 'none';
        document.getElementById('raw-data-toggle').textContent = isExpanded ? '▲' : '▼';
        const headerText = header.querySelector('span');
        headerText.innerHTML = `📋 Raw Query Results (${data.row_count} rows) - <span style="font-size:0.9em;opacity:0.8;">Click to ${isExpanded ? 'collapse' : 'expand'}</span>`;
    };
    section.appendChild(header);
    section.appendChild(content);
    return section;
}

function createDataSummary(data) {
    const results = data.results || [];
    if (results.length === 0) return '<div style="color:#aaa;">No data to summarize</div>';
    const firstRow = results[0];
    const keys = Object.keys(firstRow);
    const analysis = { totalRows: results.length, columns: keys.length, dataTypes: {}, ranges: {}, uniqueValues: {} };
    keys.forEach(key => {
        const values = results.map(row => row[key]).filter(v => v !== null && v !== undefined);
        const sampleValue = values[0];
        if (typeof sampleValue === 'number') {
            analysis.dataTypes[key] = 'number';
            analysis.ranges[key] = { min: Math.min(...values), max: Math.max(...values), avg: (values.reduce((a,b)=>a+b,0) / values.length).toFixed(2) };
        } else if (typeof sampleValue === 'boolean') {
            analysis.dataTypes[key] = 'boolean';
            const trueCount = values.filter(v => v === true).length;
            analysis.uniqueValues[key] = { true: trueCount, false: values.length - trueCount };
        } else if (typeof sampleValue === 'object' && sampleValue !== null) {
            analysis.dataTypes[key] = 'object';
            analysis.uniqueValues[key] = `Complex objects (${values.length} entries)`;
        } else {
            analysis.dataTypes[key] = 'string';
            const unique = [...new Set(values.map(v => typeof v === 'object' ? JSON.stringify(v) : v))];
            analysis.uniqueValues[key] = unique.length <= 10 ? unique : `${unique.length} unique values`;
        }
    });
    let summaryHtml = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:15px;margin-bottom:15px;">
            <div style="color:#28a745;"><strong>📊 Rows:</strong> ${analysis.totalRows}</div>
            <div style="color:#17a2b8;"><strong>📋 Columns:</strong> ${analysis.columns}</div>
            <div style="color:#ffc107;"><strong>🕐 Query Time:</strong> ${new Date().toLocaleTimeString()}</div>
        </div>
        <div style="margin-top:15px;">
            <strong style="color:#6c63ff;">Column Analysis:</strong>
            <div style="margin-top:10px;display:grid;gap:8px;">
    `;
    keys.forEach(key => {
        const type = analysis.dataTypes[key];
        const typeIcon = type === 'number' ? '🔢' : type === 'boolean' ? '✅' : type === 'object' ? '🏗️' : '📝';
        summaryHtml += `<div style="padding:8px 12px;background:rgba(255,255,255,0.05);border-radius:6px;display:flex;justify-content:space-between;">`;
        summaryHtml += `<span>${typeIcon} <strong>${key}</strong> (${type})</span>`;
        if (type === 'number' && analysis.ranges[key]) {
            const range = analysis.ranges[key];
            summaryHtml += `<span style="color:#aaa;font-size:0.9em;">min: ${range.min}, max: ${range.max}, avg: ${range.avg}</span>`;
        } else if (type === 'boolean' && analysis.uniqueValues[key]) {
            const counts = analysis.uniqueValues[key];
            summaryHtml += `<span style="color:#aaa;font-size:0.9em;">true: ${counts.true}, false: ${counts.false}</span>`;
        } else if (type === 'string') {
            summaryHtml += `<span style="color:#aaa;font-size:0.9em;">${analysis.uniqueValues[key]}</span>`;
        }
        summaryHtml += `</div>`;
    });
    summaryHtml += `</div></div>`;
    return summaryHtml;
}

function createBooleanBreakdownChart(chartData, chartType) {
    const booleanKey = chartData.booleanKey;
    const valueKey = chartData.valueKey;
    const groups = {};
    const details = {};
    chartData.data.forEach(row => {
        const key = row[booleanKey] ? 'Processed (True)' : 'Unprocessed (False)';
        const shortKey = row[booleanKey] ? 'True' : 'False';
        if (!groups[key]) { groups[key] = 0; details[key] = { count: 0, percentage: 0, rawValue: shortKey, description: row[booleanKey] ? 'Successfully processed documents' : 'Documents pending processing' }; }
        groups[key] += row[valueKey] || 0; details[key].count = groups[key];
    });
    const total = Object.values(groups).reduce((a, b) => a + b, 0);
    Object.keys(details).forEach(k => { details[k].percentage = ((groups[k] / total) * 100).toFixed(1); });
    const labels = Object.keys(groups); const values = Object.values(groups);
    const colors = { 'Processed (True)': '#28a745', 'Unprocessed (False)': '#dc3545' };
    const backgroundColors = labels.map(label => colors[label] || chartColors[0]);
    if (chartType === 'bar') {
        return { type: 'bar', data: { labels: labels.map(l => l.replace(' (True)', '').replace(' (False)', '')), datasets: [{ label: `${valueKey.replace(/_/g, ' ').toUpperCase()} Count`, data: values, backgroundColor: backgroundColors, borderColor: backgroundColors, borderWidth: 2, borderRadius: 6, borderSkipped: false }] }, options: { ...getChartOptions('bar'), plugins: { ...getChartOptions('bar').plugins, title: { display: true, text: `${booleanKey} Analysis - Total: ${total.toLocaleString()}`, color: '#e0e0e0', font: { size: 16, weight: 'bold' } } } } };
    } else {
        return { type: chartType, data: { labels, datasets: [{ data: values, backgroundColor: backgroundColors, borderColor: '#ffffff', borderWidth: 3, hoverBackgroundColor: backgroundColors.map(c => c + 'CC'), hoverBorderWidth: 4 }] }, options: { ...getChartOptions(chartType), plugins: { ...getChartOptions(chartType).plugins, title: { display: true, text: `${booleanKey} Distribution - Total: ${total.toLocaleString()}`, color: '#e0e0e0', font: { size: 16, weight: 'bold' } }, tooltip: { ...getChartOptions(chartType).plugins.tooltip, callbacks: { title: function(ctx){ return ctx[0].label; }, label: function(ctx){ const label = ctx.label; const value = ctx.raw; const tot = ctx.dataset.data.reduce((a,b)=>a+b,0); const pct = ((value/tot)*100).toFixed(1); return [`Count: ${value.toLocaleString()}`, `Percentage: ${pct}%`, `Description: ${details[label]?.description || 'Data point'}`]; } } } } } };
    }
}

function createMultiRowMetricsChart(chartData, chartType) {
    const labelKey = chartData.stringKeys[0] || 'row';
    const valueKey = chartData.numericKeys[0];
    const labels = chartData.data.map((row, i) => (labelKey === 'row' ? `Row ${i + 1}` : String(row[labelKey])));
    const values = chartData.data.map(row => row[valueKey] || 0);
    if (chartType === 'pie' || chartType === 'doughnut') {
        return { type: chartType, data: { labels, datasets: [{ data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: '#ffffff', borderWidth: 2 }] }, options: getChartOptions(chartType) };
    } else {
        return { type: 'bar', data: { labels, datasets: [{ label: valueKey.replace(/_/g, ' ').toUpperCase(), data: values, backgroundColor: chartColors.slice(0, values.length), borderColor: chartColors[0], borderWidth: 2 }] }, options: getChartOptions('bar') };
    }
}

window.addEventListener('load', function() { checkConnection(); loadHandlers(); });

// Auth helpers
async function logout() {
    try {
        await fetch('/logout', { method: 'POST' });
        window.location.href = '/login.html';
    } catch (e) {
        window.location.href = '/login.html';
    }
}

async function loadUserInfo() {
    try {
        const r = await fetch('/api/user-info');
        if (r.ok) {
            const user = await r.json();
            const el = document.getElementById('currentUser');
            if (el) el.textContent = user.username;
        }
    } catch (e) {}
}

// Initialize user info on load
window.addEventListener('load', loadUserInfo);

