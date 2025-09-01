class SessionDataViewer {
    constructor() {
        this.data = [];
        this.filteredData = [];
        this.currentIndex = 0;
        this.sessionsViewed = 0; // Track how many sessions have been viewed
        this.autoUpdateEnabled = false; // Enable auto-update after 2 sessions
        this.autoDownloadEnabled = false; // Auto PDF toggle state
        this.autoDownloadTimer = null; // Pending auto-download timer id
        // API state
        this.apiState = {
            token: 'eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJkaXJvbGFic0BnbWFpbC5jb20iLCJhcGlrZXkiOiIzNjE1NmNjODM5YmE5NzI3MmJjNDI2ZDc5YzcyYTQxZiIsImlhdCI6MTY1MTY3MDkzOX0.17jQ1btOzBpCObAxC7SBkI9rmXJML7j1UH_oJpVxcvb2tOHlXisQ3ouM6Tst9GjnuDIoF7rvpkqBRhGDu8Q4rQ',
            agent: { checkfors3: false, get_reason: false },
            qa: { source: 's3' },
            paddle: {}
        };
        this.initializeElements();
        this.bindEvents();
        this.loadLocalData();
    }

    initializeElements() {
        // Buttons and controls
        this.loadDataBtn = document.getElementById('loadDataBtn');
        this.fileInput = document.getElementById('fileInput');
        this.prevBtn = document.getElementById('prevBtn');
        this.nextBtn = document.getElementById('nextBtn');
        
        // Filters
        this.extractionTypeFilter = document.getElementById('extractionTypeFilter');
        this.qaStatusFilter = document.getElementById('qaStatusFilter');
        
        // API split buttons
        this.agentMainBtn = document.getElementById('agentMainBtn');
        this.agentToggle = document.getElementById('agentToggle');
        this.agentMenu = document.getElementById('agentMenu');
        this.agentActionGroup = document.getElementById('agentActionGroup');
        this.toggleCheckS3 = document.getElementById('toggleCheckS3');
        this.toggleGetReason = document.getElementById('toggleGetReason');

        this.qaMainBtn = document.getElementById('qaMainBtn');
        this.qaToggle = document.getElementById('qaToggle');
        this.qaMenu = document.getElementById('qaMenu');
        this.qaActionGroup = document.getElementById('qaActionGroup');
        this.qaSourceS3 = document.getElementById('qaSourceS3');
        this.qaSourceAgent = document.getElementById('qaSourceAgent');

        this.paddleMainBtn = document.getElementById('paddleMainBtn');
        this.paddleToggle = document.getElementById('paddleToggle');
        this.paddleMenu = document.getElementById('paddleMenu');
        this.paddleActionGroup = document.getElementById('paddleActionGroup');
        this.expectedPdfName = document.getElementById('expectedPdfName');

        // API side panel
        this.apiSidePanel = document.getElementById('apiSidePanel');
        this.apiPanelTitle = document.getElementById('apiPanelTitle');
        this.apiPanelClose = document.getElementById('apiPanelClose');
        this.apiRerunBtn = document.getElementById('apiRerunBtn');
        this.apiDownloadBtn = document.getElementById('apiDownloadBtn');
        this.apiResponseContent = document.getElementById('apiResponseContent');

        // Small popup for Paddle OCR
        this.paddlePopup = document.getElementById('paddlePopup');
        this.paddleDownloadBtn = document.getElementById('paddleDownloadBtn');
        this.paddlePopupClose = document.getElementById('paddlePopupClose');

        // Warning modal
        this.warningModal = document.getElementById('warningModal');
        this.warningApiName = document.getElementById('warningApiName');
        this.warningSessionId = document.getElementById('warningSessionId');
        this.warningCancel = document.getElementById('warningCancel');
        this.warningProceed = document.getElementById('warningProceed');

        // Session editor modal
        this.sessionEditorModal = document.getElementById('sessionEditorModal');
        this.sessionEditorTextarea = document.getElementById('sessionEditorTextarea');
        this.sessionEditorJsonTextarea = document.getElementById('sessionEditorJsonTextarea');
        this.modeTxt = document.getElementById('modeTxt');
        this.modeJson = document.getElementById('modeJson');
        this.modeSheets = document.getElementById('modeSheets');
        this.editorTxtWrap = document.getElementById('editorTxtWrap');
        this.editorJsonWrap = document.getElementById('editorJsonWrap');
        this.editorSheetsWrap = document.getElementById('editorSheetsWrap');
        this.sessionEditorClose = document.getElementById('sessionEditorClose');
        this.sessionEditorCancel = document.getElementById('sessionEditorCancel');
        this.sessionEditorSave = document.getElementById('sessionEditorSave');
        // Google Sheets controls
        this.gsUrlInput = document.getElementById('gsUrlInput');
        this.gsSubsheetSelect = document.getElementById('gsSubsheetSelect');
        this.gsAddSubsheetBtn = document.getElementById('gsAddSubsheetBtn');
        this.gsPopulateFromRedoBtn = document.getElementById('gsPopulateFromRedoBtn');
        this.gsExtraHeadersWrap = document.getElementById('gsExtraHeadersWrap');
        this.gsHeadersCheckboxes = document.getElementById('gsHeadersCheckboxes');
        this.gsCommentSelectRow = document.getElementById('gsCommentSelectRow');
        this.gsCommentHeader = document.getElementById('gsCommentHeader');
        this.gsMappingWrap = document.getElementById('gsMappingWrap');
        this.gsMapStatus = document.getElementById('gsMapStatus');
        this.gsMapRemarks = document.getElementById('gsMapRemarks');
        this.gsMapFeedback = document.getElementById('gsMapFeedback');
        this.gsSaveMappingBtn = document.getElementById('gsSaveMappingBtn');
        
        // Display elements
        this.sessionContainer = document.getElementById('sessionContainer');
        this.loadingMessage = document.getElementById('loadingMessage');
        this.errorMessage = document.getElementById('errorMessage');
        this.errorText = document.getElementById('errorText');
        
        // Session info elements
        this.sessionTitle = document.getElementById('sessionTitle');
        this.sessionCount = document.getElementById('sessionCount');
        this.currentSession = document.getElementById('currentSession');
        this.totalSessions = document.getElementById('totalSessions');
        this.extractionTypeBadge = document.getElementById('extractionTypeBadge');
        this.qaStatusBadge = document.getElementById('qaStatusBadge');
        
        // Content elements
        this.downloadLink = document.getElementById('downloadLink');
        this.downloadUrl = document.getElementById('downloadUrl');
        this.redoBadges = document.getElementById('redoBadges');
        this.objectJson = document.getElementById('objectJson');
        this.hiAgentJson = document.getElementById('hiAgentJson');
        this.s3Json = document.getElementById('s3Json');
        
        // PDF viewer elements
        this.viewPdfBtn = document.getElementById('viewPdfBtn');
        this.closePdfBtn = document.getElementById('closePdfBtn');
        this.pdfViewerSection = document.getElementById('pdfViewerSection');
        this.pdfViewerContainer = document.getElementById('pdfViewerContainer');
        this.pdfDropZone = document.getElementById('pdfDropZone');
        this.pdfViewer = document.getElementById('pdfViewer');
        this.pdfError = document.getElementById('pdfError');
        this.localPdfInput = document.getElementById('localPdfInput');
        this.togglePdfBtn = document.getElementById('togglePdfBtn');
        this.rightPdfPanel = document.querySelector('.right-pdf-panel');
        this.leftContentPanel = document.querySelector('.left-content-panel');
        this.mainContentWrapper = document.querySelector('.main-content-wrapper');
        this.toggleAutoDownload = document.getElementById('toggleAutoDownload');
        
        // PDF viewer state
        this.currentPdfUrl = '';
        this.isPdfViewerOpen = false;


        
        // Initialize sticky scroll behavior
        this.initializeStickyScroll();
    }

    bindEvents() {
        this.loadDataBtn.addEventListener('click', () => this.openSessionEditor());
        this.fileInput.addEventListener('change', (e) => this.handleFileLoad(e));
        this.prevBtn.addEventListener('click', () => this.navigateSession(-1));
        this.nextBtn.addEventListener('click', () => this.navigateSession(1));
        this.extractionTypeFilter.addEventListener('change', () => this.applyFilters());
        this.qaStatusFilter.addEventListener('change', () => this.applyFilters());
        
        // Split button toggles
        this.agentToggle.addEventListener('click', () => this.toggleMenu(this.agentActionGroup));
        this.qaToggle.addEventListener('click', () => this.toggleMenu(this.qaActionGroup));
        this.paddleToggle.addEventListener('click', () => this.toggleMenu(this.paddleActionGroup));
        document.addEventListener('click', (e) => {
            [this.agentActionGroup, this.qaActionGroup, this.paddleActionGroup].forEach(group => {
                if (!group.contains(e.target)) group.classList.remove('open');
            });
        });

        // Dropdown inputs
        this.toggleCheckS3.addEventListener('change', (e) => {
            this.apiState.agent.checkfors3 = !!e.target.checked;
        });
        this.toggleGetReason.addEventListener('change', (e) => {
            this.apiState.agent.get_reason = !!e.target.checked;
        });
        this.qaSourceS3.addEventListener('change', () => { this.apiState.qa.source = 's3'; });
        this.qaSourceAgent.addEventListener('change', () => { this.apiState.qa.source = 'agent'; });

        // Main actions
        this.agentMainBtn.addEventListener('click', () => this.onMainBtnClick('agent'));
        this.qaMainBtn.addEventListener('click', () => this.onMainBtnClick('qa'));
        this.paddleMainBtn.addEventListener('click', () => this.onMainBtnClick('paddle'));

        // Panel actions
        this.apiPanelClose.addEventListener('click', () => this.hideApiPanel());
        this.apiRerunBtn.addEventListener('click', () => this.rerunLastApi());

        // Paddle popup actions
        this.paddlePopupClose.addEventListener('click', () => this.hidePaddlePopup());

        // Warning modal actions
        this.warningCancel.addEventListener('click', () => this.hideWarningModal());
        this.warningProceed.addEventListener('click', () => this.proceedWithWarning());

        // Session editor actions
        this.sessionEditorClose.addEventListener('click', () => this.hideSessionEditor());
        this.sessionEditorCancel.addEventListener('click', () => this.hideSessionEditor());
        this.sessionEditorSave.addEventListener('click', () => this.saveSessionIds());
        this.modeTxt.addEventListener('change', () => this.updateEditorMode());
        this.modeJson.addEventListener('change', () => this.updateEditorMode());
        if (this.modeSheets) this.modeSheets.addEventListener('change', () => this.updateEditorMode());
        // Google Sheets events
        if (this.gsUrlInput) this.gsUrlInput.addEventListener('change', () => this.refreshGSubSheets());
        if (this.gsAddSubsheetBtn) this.gsAddSubsheetBtn.addEventListener('click', () => this.createSubsheetFromTemplate());
        if (this.gsPopulateFromRedoBtn) this.gsPopulateFromRedoBtn.addEventListener('click', () => this.populateSheetFromRedo());
        if (this.gsSaveMappingBtn) this.gsSaveMappingBtn.addEventListener('click', () => this.saveGSheetMapping());

        // Make API panel draggable
        this.makeDraggable(this.apiSidePanel);
        
        // PDF viewer events
        this.viewPdfBtn.addEventListener('click', () => this.openPdfViewer());
        // Intercept download to open in-memory blob via proxy
        this.downloadLink.addEventListener('click', (e) => this.handleInMemoryPdf(e));
        // Also use the same inline flow when View PDF is clicked and a URL is available
        this.viewPdfBtn.addEventListener('click', async () => {
            const url = (this.currentPdfUrl || this.downloadLink?.href || '').trim();
            if (url && url !== '#') {
                try { await this.handleInMemoryPdf(new Event('click')); } catch (_) {}
            }
        });
        this.closePdfBtn.addEventListener('click', () => this.closePdfViewer());
        // Global keyboard shortcuts
        document.addEventListener('keydown', (e) => this.onKeyDown(e));
        this.localPdfInput.addEventListener('change', (e) => this.handleLocalPdfLoad(e));
        if (this.toggleAutoDownload) {
            // restore persisted state
            try { this.autoDownloadEnabled = sessionStorage.getItem('autoDownload') === 'true'; } catch(_) { this.autoDownloadEnabled = false; }
            this.toggleAutoDownload.checked = !!this.autoDownloadEnabled;
            this.toggleAutoDownload.addEventListener('change', (e) => {
                this.autoDownloadEnabled = !!e.target.checked;
                try { sessionStorage.setItem('autoDownload', String(this.autoDownloadEnabled)); } catch(_){}
            });
        }
        
        // Drag and drop events
        this.setupDragAndDrop();
        
        // PDF panel toggle
        this.togglePdfBtn.addEventListener('click', () => this.togglePdfPanel());
        
        // Initialize resize functionality
        this.initializeResizeHandlers();
        
        // Keyboard navigation
        document.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft') this.navigateSession(-1);
            if (e.key === 'ArrowRight') this.navigateSession(1);
            if (e.key === 'Escape' && this.isPdfViewerOpen) this.closePdfViewer();
        });

        // Inline Google Sheets updates from viewer
        this.installInlineSheetUpdater();
    }

    toggleMenu(groupEl) {
        groupEl.classList.toggle('open');
    }

    async loadLocalData() {
        try {
            // Always bypass cache so newly-failed sessions show up
            const response = await fetch('session_data_results.json', { cache: 'no-store' });
            
            if (response.ok) {
                const data = await response.json();
                this.processData(data);
                this.showMessage('Data loaded successfully!', 'success');
            } else {
                this.showLoadingMessage();
            }
        } catch (error) {
            console.log('Auto-load failed:', error);
            this.showLoadingMessage();
        }
    }

    handleFileLoad(event) {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                this.processData(data);
                this.showMessage('File loaded successfully!', 'success');
            } catch (error) {
                this.showError('Invalid JSON file. Please check the file format.');
            }
        };
        reader.readAsText(file);
    }

    processData(data) {
        if (!Array.isArray(data)) {
            this.showError('Data should be an array of session objects.');
            return;
        }

        // Normalize failed entries that have null objects
        this.data = data.map((s) => {
            const copy = { ...s };
            if (String(copy.status || '').toLowerCase() === 'failed') {
                copy.extraction_type = copy.extraction_type || 'failed';
                copy.hiAgentData = copy.hiAgentData || {};
                copy.data_on_s3 = copy.data_on_s3 || {};
                copy.object_data = copy.object_data || {};
            }
            return copy;
        });
        this.applyFilters();
        this.updateSessionCount();
        
        if (this.filteredData.length > 0) {
            this.currentIndex = 0;
            this.displayCurrentSession();
            this.hideMessages();
        } else {
            this.showError('No valid session data found.');
        }
    }

    applyFilters() {
        const extractionType = (this.extractionTypeFilter.value || '').toLowerCase();
        const qaStatus = this.qaStatusFilter.value; // 'true' | 'false' | ''

        const getQaPass = (s) => {
            const qa = (s?.hiAgentData?.qaCheckAgent) || (s?.hiAgentData?.hiAgentData?.qaCheckAgent);
            if (!qa) return null;
            if (typeof qa.qa_pass === 'boolean') return qa.qa_pass;
            if (qa.qa_pass !== undefined && qa.qa_pass !== null) return Boolean(qa.qa_pass);
            return null;
        };

        this.filteredData = this.data.filter((session) => {
            const typeVal = (session?.extraction_type || '').toLowerCase();
            const isFailed = String(session?.status || '').toLowerCase() === 'failed';
            const typeMatches = extractionType === 'failed' ? isFailed : (!extractionType || typeVal === extractionType);
            const matchesExtraction = typeMatches;

            if (!qaStatus) return matchesExtraction;
            const qaPass = getQaPass(session);
            const matchesQA = qaPass !== null && qaPass.toString() === qaStatus;
            return matchesExtraction && matchesQA;
        });

        // Always reset to the first item after filtering
        this.currentIndex = 0;

        this.updateNavigationButtons();
        this.updateSessionInfo();
        if (this.filteredData.length > 0) {
            this.displayCurrentSession();
        } else {
            this.showError('No sessions match the selected filters.');
        }
    }

    async navigateSession(direction) {
        if (this.filteredData.length === 0) return;
        
        // If navigating forward (next button) and auto-update is enabled, check for updates
        if (direction > 0 && this.autoUpdateEnabled) {
            await this.checkAndUpdateData();
        }
        
        this.currentIndex += direction;
        
        if (this.currentIndex < 0) {
            this.currentIndex = 0;
        } else if (this.currentIndex >= this.filteredData.length) {
            this.currentIndex = this.filteredData.length - 1;
        }
        
        // Clear PDF viewer when switching sessions
        if (this.isPdfViewerOpen) {
            this.clearPreviousPdf();
            this.showDropZone();
        }
        
        this.displayCurrentSession();
        
        // Reset API button states when switching sessions
        this.resetApiButtonStates();
        
        // Track sessions viewed and enable auto-update after 2 sessions
        this.sessionsViewed++;
        if (this.sessionsViewed >= 2 && !this.autoUpdateEnabled) {
            this.autoUpdateEnabled = true;
            this.showMessage('Auto-update enabled! Data will refresh when you click Next.', 'info');
        }

        // Auto-download PDF if toggle is enabled and moving forward
        if (direction > 0 && this.autoDownloadEnabled) {
            const url = (this.currentPdfUrl || this.downloadLink?.href || '').trim();
            if (url && url !== '#') {
                // Cancel any prior scheduled download
                if (this.autoDownloadTimer) {
                    clearTimeout(this.autoDownloadTimer);
                    this.autoDownloadTimer = null;
                }
                // Schedule a delayed download; if user clicks Next again before timeout, it will be cleared
                this.autoDownloadTimer = setTimeout(() => {
                    this.autoDownloadTimer = null;
                    this.handleInMemoryPdf(new Event('click'));
                }, 2500);
            }
        } else {
            // Cancel pending timer when navigating backwards or toggle off
            if (this.autoDownloadTimer) {
                clearTimeout(this.autoDownloadTimer);
                this.autoDownloadTimer = null;
            }
        }
    }

    async checkAndUpdateData() {
        try {
            // Preserve current session info before updating
            const currentSessionId = this.filteredData[this.currentIndex]?.session;
            
            const response = await fetch('session_data_results.json');
            
            if (response.ok) {
                const newData = await response.json();
                
                // Check if data has actually changed
                if (JSON.stringify(newData) !== JSON.stringify(this.data)) {
                    // Data has changed, update it
                    this.data = newData;
                    this.applyFilters();
                    
                    // Try to find the current session in the new data
                    if (currentSessionId) {
                        const newIndex = this.filteredData.findIndex(session => session.session === currentSessionId);
                        if (newIndex !== -1) {
                            this.currentIndex = newIndex;
                            this.showMessage('Data updated! Staying on current session.', 'success');
                        } else {
                            // Current session not found, stay at current index but show warning
                            if (this.currentIndex >= this.filteredData.length) {
                                this.currentIndex = this.filteredData.length - 1;
                            }
                            this.showMessage('Data updated! Current session not found in new data.', 'warning');
                        }
                    }
                    
                    this.updateSessionCount();
                    this.updateNavigationButtons();
                    this.updateSessionInfo();
                }
            }
        } catch (error) {
            console.log('Auto-update check failed:', error);
            // Silently fail - don't show error to user since this is automatic
        }
    }

    displayCurrentSession() {
        if (!this.filteredData[this.currentIndex]) return;
        
        const session = this.filteredData[this.currentIndex];
        
        // Update session title
        this.sessionTitle.textContent = session.session;
        
        // Update badges
        this.updateBadges(session);
        
        // Update download section
        this.updateDownloadSection(session);

        // Update expected name for OCR dropdown info
        if (this.expectedPdfName) {
            this.expectedPdfName.textContent = session.session || '';
            // Add a small visual indication that this updated
            this.expectedPdfName.style.background = '#e6fffa';
            setTimeout(() => {
                this.expectedPdfName.style.background = 'transparent';
            }, 500);
        }
        
        // Update JSON sections
        this.updateJsonSection(this.objectJson, session.object_data);
        this.updateJsonSection(this.hiAgentJson, session.hiAgentData);
        this.updateJsonSection(this.s3Json, session.data_on_s3);
        
        // Update navigation
        this.updateNavigationButtons();
        this.updateSessionInfo();
        
        // Show session container
        this.sessionContainer.style.display = 'block';
    }

    // ===== API integration =====
    onMainBtnClick(which) {
        const button = (which === 'agent' ? this.agentMainBtn : which === 'qa' ? this.qaMainBtn : this.paddleMainBtn);
        const mode = button.dataset.mode || 'run'; // Default to 'run' if not set
        
        if (mode === 'show') {
            // Open panel with last stored response
            const sid = this.getCurrentSessionId();
            if (which === 'agent') {
                const data = this.loadSessionData('agentExtraction');
                if (data) {
                    this.showApiPanel('Agent Extraction Response', data);
                } else {
                    this.showMessage('No stored response found. Please run Agent Extraction first.', 'warning');
                    return;
                }
            } else if (which === 'qa') {
                const data = this.loadSessionData('automatedQa');
                if (data) {
                    this.showApiPanel('Automated QA Response', data);
                } else {
                    this.showMessage('No stored response found. Please run Automated QA first.', 'warning');
                    return;
                }
            } else {
                const note = 'PDF generated. Use Rerun to generate and download again if needed.';
                this.showApiPanel('Paddle OCR', note);
            }
            return;
        }

        // Check for ChatGPT sessions and show warning for agent/qa APIs
        if ((which === 'agent' || which === 'qa') && this.isCurrentSessionChatGPT()) {
            this.showWarningModal(which === 'agent' ? 'Agent Extraction' : 'Automated QA Check', which);
            return;
        }

        // Run per API
        if (which === 'agent') this.runAgentExtraction();
        if (which === 'qa') this.runAutomatedQa();
        if (which === 'paddle') this.runPaddleOcr();
    }

    getCurrentSessionId() {
        const s = this.filteredData[this.currentIndex];
        return s?.session || '';
    }

    getTemplateId() {
        const s = this.filteredData[this.currentIndex];
        // Try multiple possible template field names from the JSON response
        return s?.template_id || s?.template || s?.templateId || s?.object_data?.template || '';
    }

    setButtonLoading(btnEl, isLoading) {
        if (!btnEl) return;
        if (isLoading) {
            btnEl.disabled = true;
            btnEl.dataset.original = btnEl.querySelector('.btn-label')?.textContent || btnEl.textContent;
            btnEl.querySelector('.btn-label')?.replaceChildren();
            btnEl.querySelector('.btn-label')?.append(this.createSpinner('Running...'));
        } else {
            btnEl.disabled = false;
            const original = btnEl.dataset.original;
            if (original && btnEl.querySelector('.btn-label')) btnEl.querySelector('.btn-label').textContent = original;
        }
    }

    createSpinner(text) {
        const span = document.createElement('span');
        span.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${text}`;
        return span;
    }

    showApiPanel(title, content, enableDownload=false, downloadBlob=null, downloadName='file.pdf') {
        this.apiPanelTitle.textContent = title;
        this.apiResponseContent.textContent = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
        this.apiDownloadBtn.style.display = enableDownload ? 'inline-flex' : 'none';
        if (enableDownload && downloadBlob) {
            const blobUrl = URL.createObjectURL(downloadBlob);
            this.apiDownloadBtn.onclick = () => {
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = downloadName;
                a.click();
            };
        } else {
            this.apiDownloadBtn.onclick = null;
        }
        
        // Reset panel position and size
        this.resetApiPanelPosition();
        this.apiSidePanel.classList.remove('hidden');
        
        // Hide PDF drop-down menus if open
        [this.agentActionGroup, this.qaActionGroup, this.paddleActionGroup].forEach(g => g.classList.remove('open'));
    }

    resetApiPanelPosition() {
        this.apiSidePanel.style.top = '20px';
        this.apiSidePanel.style.right = '20px';
        this.apiSidePanel.style.left = 'auto';
        this.apiSidePanel.style.width = 'auto';
        this.apiSidePanel.style.height = 'auto';
    }

    hideApiPanel() {
        this.apiSidePanel.classList.add('hidden');
    }

    saveSessionData(key, value) {
        const sid = this.getCurrentSessionId();
        if (!sid) return;
        const storeKey = `${sid}:${key}`;
        sessionStorage.setItem(storeKey, JSON.stringify(value));
    }

    loadSessionData(key) {
        const sid = this.getCurrentSessionId();
        if (!sid) return null;
        const storeKey = `${sid}:${key}`;
        const val = sessionStorage.getItem(storeKey);
        return val ? JSON.parse(val) : null;
    }

    // API 1: Agent Extraction
    async runAgentExtraction() {
        const btn = this.agentMainBtn;
        this.setButtonLoading(btn, true);
        const sessionid = this.getCurrentSessionId();
        const templateId = this.getTemplateId();
        const checkfors3 = !!this.apiState.agent.checkfors3;
        const get_reason = !!this.apiState.agent.get_reason;

        if (!sessionid) {
            this.showMessage('No session ID available. Please load data first.', 'error');
            this.setButtonLoading(btn, false);
            return;
        }

        try {
            const resp = await fetch('http://127.0.0.1:5006/agent-extraction', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Auth-Token': this.apiState.token
                },
                body: JSON.stringify({ docid: sessionid, template: templateId, checkfors3, get_reason })
            });
            
            if (!resp.ok) {
                const errorText = await resp.text().catch(() => 'Unknown error');
                console.error('Agent Extraction API Error:', resp.status, errorText);
                throw new Error(`HTTP ${resp.status}: ${errorText}`);
            }
            
            const json = await resp.json().catch((e) => {
                console.error('Agent Extraction JSON parsing error:', e);
                return { error: 'Invalid JSON response from server' };
            });

            // Save for future use
            this.saveSessionData('agentExtraction', json);

            // Update button label for show
            this.agentMainBtn.querySelector('.btn-label').textContent = 'Show Agent Extraction Response';
            this.agentMainBtn.dataset.mode = 'show';

            this.showApiPanel('Agent Extraction Response', json);
            this.lastApi = { name: 'agent', runner: () => this.runAgentExtraction() };
        } catch (e) {
            console.error('Agent Extraction error:', e);
            this.showMessage(`Agent Extraction failed: ${e.message || 'Unknown error'}`, 'error');
        } finally {
            this.setButtonLoading(btn, false);
        }
    }

    // API 2: Automated QA Check
    async runAutomatedQa() {
        const btn = this.qaMainBtn;
        this.setButtonLoading(btn, true);
        const sessionid = this.getCurrentSessionId();

        if (!sessionid) {
            this.showMessage('No session ID available. Please load data first.', 'error');
            this.setButtonLoading(btn, false);
            return;
        }

        let extractedfields = null;
        if (this.apiState.qa.source === 'agent') {
            const agentResp = this.loadSessionData('agentExtraction');
            if (!agentResp) {
                alert('Please run Agent Extraction first.');
                this.setButtonLoading(btn, false);
                return;
            }
            extractedfields = agentResp;
        } else {
            // from S3 in page state
            const s = this.filteredData[this.currentIndex];
            extractedfields = s?.data_on_s3 || {};
        }

        try {
            const resp = await fetch('http://127.0.0.1:5006/automated-qa', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Auth-Token': this.apiState.token
                },
                body: JSON.stringify({ sessionid, extractedfields })
            });
            
            if (!resp.ok) {
                const errorText = await resp.text().catch(() => 'Unknown error');
                console.error('Automated QA API Error:', resp.status, errorText);
                throw new Error(`HTTP ${resp.status}: ${errorText}`);
            }
            
            const json = await resp.json().catch((e) => {
                console.error('Automated QA JSON parsing error:', e);
                return { error: 'Invalid JSON response from server' };
            });

            this.saveSessionData('automatedQa', json);
            this.qaMainBtn.querySelector('.btn-label').textContent = 'Show Automated QA Response';
            this.qaMainBtn.dataset.mode = 'show';
            this.showApiPanel('Automated QA Response', json);
            this.lastApi = { name: 'qa', runner: () => this.runAutomatedQa() };
        } catch (e) {
            console.error('Automated QA error:', e);
            this.showMessage(`Automated QA failed: ${e.message || 'Unknown error'}`, 'error');
        } finally {
            this.setButtonLoading(btn, false);
        }
    }

    // API 3: Paddle OCR Extracted PDF
    async runPaddleOcr() {
        const btn = this.paddleMainBtn;
        this.setButtonLoading(btn, true);
        const sessionid = this.getCurrentSessionId();

        try {
            // Try local bridge auto-locate first
            let resp = await fetch('http://127.0.0.1:5006/paddle-ocr', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionid })
            });

            let blob;
            if (resp.ok && (resp.headers.get('content-type') || '').includes('application/pdf')) {
                blob = await resp.blob();
            } else {
                // Ask for a local PDF and upload via bridge
                const fileFromPicker = await this.pickLocalPdfIfExists(sessionid);
                if (!fileFromPicker) {
                    alert(`Please upload/select the PDF for session ${sessionid}.`);
                    this.setButtonLoading(btn, false);
                    return;
                }
                const form = new FormData();
                form.append('sessionid', sessionid);
                form.append('file', fileFromPicker, `${sessionid}.pdf`);
                resp = await fetch('http://127.0.0.1:5006/paddle-ocr-upload', { method: 'POST', body: form });
                blob = await resp.blob();
            }
            this.paddleMainBtn.querySelector('.btn-label').textContent = 'Show Paddle OCR Result';
            this.paddleMainBtn.dataset.mode = 'show';
            this.showPaddlePopup(blob, `${sessionid}-paddle-ocr.pdf`);
            this.lastApi = { name: 'paddle', runner: () => this.runPaddleOcr() };
        } catch (e) {
            console.error('Paddle OCR error:', e);
            this.showMessage(`Paddle OCR failed: ${e.message || 'Unknown error'}`, 'error');
        } finally {
            this.setButtonLoading(btn, false);
        }
    }

    async pickLocalPdfIfExists(sessionid) {
        // Try to preselect file from utility folder hint, but browsers can't auto-pick; open picker instead
        return new Promise((resolve) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.pdf';
            input.onchange = () => {
                resolve(input.files && input.files[0] ? input.files[0] : null);
            };
            input.click();
        });
    }

    rerunLastApi() {
        if (this.lastApi && typeof this.lastApi.runner === 'function') {
            this.lastApi.runner();
        }
    }

    // Draggable functionality
    makeDraggable(element) {
        let isDragging = false;
        let currentX;
        let currentY;
        let initialX;
        let initialY;
        let xOffset = 0;
        let yOffset = 0;

        const header = element.querySelector('.api-panel-header');
        
        header.addEventListener('mousedown', dragStart);
        document.addEventListener('mousemove', drag);
        document.addEventListener('mouseup', dragEnd);

        function dragStart(e) {
            if (e.target.closest('button')) return; // Don't drag when clicking buttons
            
            initialX = e.clientX - xOffset;
            initialY = e.clientY - yOffset;

            if (e.target === header || header.contains(e.target)) {
                isDragging = true;
                element.style.cursor = 'grabbing';
            }
        }

        function drag(e) {
            if (isDragging) {
                e.preventDefault();
                
                currentX = e.clientX - initialX;
                currentY = e.clientY - initialY;

                xOffset = currentX;
                yOffset = currentY;

                element.style.left = currentX + 'px';
                element.style.top = currentY + 'px';
                element.style.right = 'auto';
            }
        }

        function dragEnd(e) {
            initialX = currentX;
            initialY = currentY;
            isDragging = false;
            element.style.cursor = 'move';
        }
    }

    // Paddle popup methods
    showPaddlePopup(blob, filename) {
        const blobUrl = URL.createObjectURL(blob);
        this.paddleDownloadBtn.onclick = () => {
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = filename;
            a.click();
        };
        this.paddlePopup.classList.remove('hidden');
    }

    hidePaddlePopup() {
        this.paddlePopup.classList.add('hidden');
    }

    // Session editor methods
    async openSessionEditor() {
        try {
            // Load current session IDs
            const response = await fetch('session_ids.txt');
            if (response.ok) {
                const content = await response.text();
                this.sessionEditorTextarea.value = content.trim();
            }
        } catch (e) {
            // If file doesn't exist, start with empty
            this.sessionEditorTextarea.value = '';
        }
        try {
            // Load redo JSON if exists
            const resp2 = await fetch('session_ids.json');
            if (resp2.ok) {
                const json = await resp2.json();
                this.sessionEditorJsonTextarea.value = JSON.stringify(json, null, 2);
            }
        } catch (e) { /* ignore */ }
        this.sessionEditorModal.classList.remove('hidden');
    }

    hideSessionEditor() {
        this.sessionEditorModal.classList.add('hidden');
    }

    updateEditorMode() {
        const jsonMode = this.modeJson.checked;
        const sheetsMode = this.modeSheets && this.modeSheets.checked;
        this.editorTxtWrap.style.display = (!jsonMode && !sheetsMode) ? 'block' : 'none';
        this.editorJsonWrap.style.display = jsonMode ? 'block' : 'none';
        if (this.editorSheetsWrap) this.editorSheetsWrap.style.display = sheetsMode ? 'block' : 'none';
        if (sheetsMode) {
            this.restoreLastGState();
        }
        // Hide GSheets options until headers are fetched
        if (this.gsExtraHeadersWrap) this.gsExtraHeadersWrap.style.display = 'none';
        if (this.gsMappingWrap) this.gsMappingWrap.style.display = 'none';
        if (this.gsCommentSelectRow) this.gsCommentSelectRow.style.display = 'none';
    }

    async saveSessionIds() {
        const jsonMode = this.modeJson.checked;
        const sheetsMode = this.modeSheets && this.modeSheets.checked;
        if (sheetsMode) {
            // Loader indicator on Save & Reload
            const btn = this.sessionEditorSave;
            const original = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
            try {
                await this.loadSessionsFromSheet(true);
                this.hideSessionEditor();
            } finally {
                btn.disabled = false;
                btn.innerHTML = original;
            }
            return;
        }
        const sessionIds = this.sessionEditorTextarea.value.trim();
        const redoJsonRaw = this.sessionEditorJsonTextarea.value.trim();

        if (!jsonMode && !sessionIds) {
            alert('Please enter at least one session ID');
            return;
        }

        let redoJson = null;
        if (jsonMode) {
            try {
                redoJson = redoJsonRaw ? JSON.parse(redoJsonRaw) : [];
                if (!Array.isArray(redoJson)) throw new Error('JSON must be an array');
            } catch (e) {
                this.showMessage('Invalid JSON: ' + e.message, 'error');
                return;
            }
        }

        try {
            const response = await fetch('/save-session-ids', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionIds, redoJson, mode: jsonMode ? 'json' : 'txt' })
            });

            if (response.ok) {
                this.hideSessionEditor();
                this.showMessage('Inputs saved! Refreshing data...', 'success');
                fetch('/gsheets/load-sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: (this.gsUrlInput?.value||'').trim(), sheetTitle: (this.gsSubsheetSelect?.value||'').trim(), includeHeaders: this.getSelectedHeaderNames(), commentHeader: (this.gsCommentHeader?.value || '').trim() }) }).catch(()=>{});
                fetch('/runserver').catch(() => {});
                setTimeout(() => { this.loadLocalData(); }, 3000);
            } else {
                throw new Error('Failed to save inputs');
            }
        } catch (e) {
            this.showMessage('Failed to save: ' + e.message, 'error');
        }
    }

    // ---------- Google Sheets helpers ----------
    getGUrlAndTitle() {
        const url = (this.gsUrlInput?.value || '').trim();
        const title = (this.gsSubsheetSelect?.value || '').trim();
        return { url, title };
    }

    installInlineSheetUpdater() {
        // Add a compact inline control near the session title for Developer Status and Dev Remarks
        try {
            const titleEl = document.getElementById('sessionTitle');
            if (!titleEl || titleEl.dataset.gsInlineInstalled) return;
            const wrap = document.createElement('div');
            wrap.style.display = 'flex';
            wrap.style.gap = '8px';
            wrap.style.alignItems = 'center';
            wrap.style.marginTop = '6px';
            const statusSel = document.createElement('select');
            statusSel.id = 'gsInlineStatus';
            statusSel.style.padding = '4px 6px';
            const remarksInp = document.createElement('input');
            remarksInp.id = 'gsInlineRemarks';
            remarksInp.type = 'text';
            remarksInp.placeholder = 'Dev Remarks';
            remarksInp.style.padding = '4px 6px';
            remarksInp.style.width = '240px';
            const feedbackInp = document.createElement('input');
            feedbackInp.id = 'gsInlineFeedback';
            feedbackInp.type = 'text';
            feedbackInp.placeholder = 'Feedback (optional)';
            feedbackInp.style.padding = '4px 6px';
            const updateBtn = document.createElement('button');
            updateBtn.textContent = 'Update Sheet';
            updateBtn.className = 'btn btn-primary';
            updateBtn.id = 'gsInlineUpdateBtn';
            updateBtn.style.borderRadius = '8px';
            updateBtn.style.padding = '6px 10px';
            updateBtn.style.boxShadow = '0 2px 6px rgba(0,0,0,0.1)';
            updateBtn.style.transition = 'transform 0.1s ease-in-out, opacity 0.2s';
            updateBtn.addEventListener('mouseenter', () => { updateBtn.style.transform = 'translateY(-1px)'; });
            updateBtn.addEventListener('mouseleave', () => { updateBtn.style.transform = 'translateY(0)'; });
            updateBtn.addEventListener('click', async () => {
                if (updateBtn.disabled) return;
                const prev = updateBtn.innerHTML;
                updateBtn.disabled = true;
                updateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Updating…';
                updateBtn.style.opacity = '0.8';
                try {
                    await this.updateSheetForCurrentSession();
                } finally {
                    updateBtn.disabled = false;
                    updateBtn.innerHTML = prev;
                    updateBtn.style.opacity = '1';
                }
            });
            wrap.appendChild(statusSel);
            wrap.appendChild(remarksInp);
            wrap.appendChild(feedbackInp);
            wrap.appendChild(updateBtn);
            titleEl.parentElement.appendChild(wrap);
            titleEl.dataset.gsInlineInstalled = 'true';
            // Load status options from template if available later
            this.refreshStatusOptions();
        } catch {}
    }

    async refreshStatusOptions() {
        // Try to fetch headers; if a validation list exists we cannot fetch it easily via Values API, so we accept text input fallback
        const statusSel = document.getElementById('gsInlineStatus');
        if (!statusSel) return;
        // Use static defaults if none provided; user can type remarks freely
        const defaults = ['Done', 'Pending', 'Not an Bug', 'in progress', 'under observation'];
        if (statusSel.options.length === 0) {
            defaults.forEach(v => { const o = document.createElement('option'); o.value = v; o.textContent = v; statusSel.appendChild(o); });
        }
    }

    // ---------- Keyboard shortcuts ----------
    onKeyDown(e) {
        try {
            if (!e.ctrlKey) return;
            const key = (e.key || '').toLowerCase();
            if (key === 'enter') {
                e.preventDefault();
                const btn = document.getElementById('gsInlineUpdateBtn');
                if (btn && !btn.disabled) {
                    btn.click();
                } else {
                    this.updateSheetForCurrentSession();
                }
            } else if (key === 'm') {
                e.preventDefault();
                this.flashButton(this.nextBtn);
                this.navigateSession(1);
            } else if (key === 'b') {
                e.preventDefault();
                this.flashButton(this.prevBtn);
                this.navigateSession(-1);
            }
        } catch {}
    }

    flashButton(btn) {
        if (!btn) return;
        const prevTransform = btn.style.transform;
        const prevShadow = btn.style.boxShadow;
        btn.style.transform = 'scale(0.98)';
        btn.style.boxShadow = '0 0 0 2px rgba(0,0,0,0.05) inset';
        setTimeout(() => {
            btn.style.transform = prevTransform;
            btn.style.boxShadow = prevShadow;
        }, 150);
    }

    async updateSheetForCurrentSession() {
        // Use saved last state (URL + sub sheet)
        const stateRes = await fetch('/gsheets/state');
        if (!stateRes.ok) { this.showMessage('No Google Sheet state found. Load from sheet first.', 'error'); return; }
        const st = await stateRes.json();
        const last = st.last || {}; if (!last.spreadsheetId || !last.sheetTitle) { this.showMessage('Select a sheet first.', 'error'); return; }
        const url = `https://docs.google.com/spreadsheets/d/${last.spreadsheetId}`;
        const sessionId = this.getCurrentSessionId();
        if (!sessionId) { this.showMessage('No session selected.', 'error'); return; }
        const status = (document.getElementById('gsInlineStatus')?.value || '').trim();
        const remarks = (document.getElementById('gsInlineRemarks')?.value || '').trim();
        const updates = {};
        if (status) updates['Developer Status'] = status;
        if (remarks) updates['Dev remarks (issue in field)'] = remarks; // matches example screenshot label
        const feedback = (document.getElementById('gsInlineFeedback')?.value || '').trim();
        if (feedback) updates['Feedback Required'] = feedback;
        if (Object.keys(updates).length === 0) { this.showMessage('Nothing to update.', 'error'); return; }
        try {
            const res = await fetch('/gsheets/update-cells', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, sheetTitle: last.sheetTitle, sessionId, updates }) });
            if (!res.ok) throw new Error('Update failed');
            this.showMessage('Sheet updated.', 'success');
            // Try to reflect live in UI if we can detect which field maps to which key
            const mRes = await fetch(`/gsheets/mappings?url=${encodeURIComponent(url)}&sheetTitle=${encodeURIComponent(last.sheetTitle)}`);
            if (mRes.ok) {
                const m = await mRes.json();
                const current = this.filteredData[this.currentIndex];
                if (current) {
                    current.developer_status = status || current.developer_status;
                    current.dev_remarks = remarks || current.dev_remarks;
                    current.feedback_required = feedback || current.feedback_required;
                    this.render();
                }
            }
        } catch (e) {
            this.showMessage('Update error: ' + e.message, 'error');
        }
    }

    async restoreLastGState() {
        try {
            const res = await fetch('/gsheets/state');
            if (!res.ok) return;
            const state = await res.json();
            const last = state.last || {};
            if (last.spreadsheetId) {
                const url = `https://docs.google.com/spreadsheets/d/${last.spreadsheetId}`;
                this.gsUrlInput.value = url;
                await this.refreshGSubSheets();
                if (last.sheetTitle) {
                    this.gsSubsheetSelect.value = last.sheetTitle;
                    await this.refreshHeadersCheckboxes();
                }
            }
        } catch {}
    }

    async refreshGSubSheets() {
        const url = (this.gsUrlInput?.value || '').trim();
        if (!url) return;
        try {
            const res = await fetch(`/gsheets/list-sheets?url=${encodeURIComponent(url)}`);
            if (!res.ok) throw new Error('Failed to list sub sheets');
            const data = await res.json();
            const select = this.gsSubsheetSelect;
            select.innerHTML = '<option value="">Select sub sheet...</option>';
            (data.sheets || []).forEach(t => {
                const opt = document.createElement('option');
                opt.value = t; opt.textContent = t; select.appendChild(opt);
            });
            select.addEventListener('change', () => this.refreshHeadersCheckboxes(), { once: true });
        } catch (e) {
            this.showMessage('Failed to fetch sheet names: ' + e.message, 'error');
        }
    }

    async refreshHeadersCheckboxes() {
        const { url, title } = this.getGUrlAndTitle();
        if (!url || !title) return;
        try {
            const res = await fetch(`/gsheets/headers?url=${encodeURIComponent(url)}&sheetTitle=${encodeURIComponent(title)}`);
            if (!res.ok) throw new Error('Failed to read headers');
            const data = await res.json();
            const headers = data.headers || [];
            // Expose checkboxes excluding A column (Session ID is always A)
            const box = this.gsHeadersCheckboxes; box.innerHTML = '';
            headers.forEach(h => {
                if (!h || /^\s*$/.test(h)) return;
                // Column A will be session id; still allow selecting any header except blank
                const id = 'hdr_' + h.replace(/[^a-z0-9]/gi, '_');
                const lbl = document.createElement('label');
                lbl.style.marginRight = '10px';
                const cb = document.createElement('input');
                cb.type = 'checkbox'; cb.id = id; cb.value = h;
                lbl.appendChild(cb);
                lbl.appendChild(document.createTextNode(' ' + h));
                box.appendChild(lbl);
            });
            this.gsExtraHeadersWrap.style.display = 'block';

            // Populate mapping selectors
            const optsHtml = headers.map(h => `<option value="${h}">${h}</option>`).join('');
            this.gsMapStatus.innerHTML = `<option value="">-- select --</option>` + optsHtml;
            this.gsMapRemarks.innerHTML = `<option value="">-- select --</option>` + optsHtml;
            this.gsMapFeedback.innerHTML = `<option value="">-- select --</option>` + optsHtml;
            // Populate comment single-select (optional)
            this.gsCommentHeader.innerHTML = `<option value="">-- select comment header --</option>` + optsHtml;
            this.gsCommentSelectRow.style.display = 'block';
            this.gsMappingWrap.style.display = 'block';

            // Load any saved mapping
            await this.loadGSheetMapping();
        } catch (e) {
            this.showMessage('Failed to load headers: ' + e.message, 'error');
        }
    }

    async setTemplateFromUrl() {
        const url = (this.gsUrlInput?.value || '').trim();
        if (!url) { this.showMessage('Enter a Google Sheet URL that contains only the template tab.', 'error'); return; }
        try {
            const res = await fetch('/gsheets/set-template', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
            if (!res.ok) throw new Error('Failed to set template');
            this.showMessage('Template saved. You can now create a new sub sheet from it.', 'success');
        } catch (e) {
            this.showMessage('Failed to set template: ' + e.message, 'error');
        }
    }

    async loadGSheetMapping() {
        const { url, title } = this.getGUrlAndTitle();
        if (!url || !title) return;
        try {
            const res = await fetch(`/gsheets/mappings?url=${encodeURIComponent(url)}&sheetTitle=${encodeURIComponent(title)}`);
            if (!res.ok) return;
            const m = await res.json();
            if (m.status) this.gsMapStatus.value = m.status;
            if (m.remarks) this.gsMapRemarks.value = m.remarks;
            if (m.feedback) this.gsMapFeedback.value = m.feedback;
        } catch {}
    }

    async saveGSheetMapping() {
        const { url, title } = this.getGUrlAndTitle();
        if (!url || !title) { this.showMessage('Provide sheet URL and sub sheet first.', 'error'); return; }
        const mapping = {
            status: this.gsMapStatus.value || null,
            remarks: this.gsMapRemarks.value || null,
            feedback: this.gsMapFeedback.value || null
        };
        try {
            const res = await fetch('/gsheets/mappings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, sheetTitle: title, mapping }) });
            if (!res.ok) throw new Error('Failed to save mapping');
            this.showMessage('Column mapping saved.', 'success');
        } catch (e) {
            this.showMessage('Save mapping failed: ' + e.message, 'error');
        }
    }

    async createSubsheetFromTemplate() {
        const url = (this.gsUrlInput?.value || '').trim();
        if (!url) { this.showMessage('Enter the destination Google Sheet URL first.', 'error'); return; }
        const title = prompt('Enter new sub sheet title:');
        if (!title) return;
        // Ask which template type to use
        const typeChoice = prompt('Which template type? Enter "normal" or "redo" (default: normal)', 'normal');
        const templateType = (typeChoice || 'normal').trim().toLowerCase() === 'redo' ? 'redo' : 'normal';
        this.gsAddSubsheetBtn.disabled = true;
        const originalText = this.gsAddSubsheetBtn.textContent;
        this.gsAddSubsheetBtn.textContent = 'Creating...';
        let sticky = null;
        try {
            let res = await fetch('/gsheets/create-subsheet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, title, templateType }) });
            if (!res.ok) {
                const payload = await res.json().catch(() => ({}));
                if (payload && payload.error === 'template_not_set') {
                    const tplUrl = prompt('Template not set. Paste Google Sheet URL that contains only the template tab:');
                    if (!tplUrl) { this.showMessage('Template not set.', 'error'); return; }
                    sticky = this.showStickyMessage('Setting template...', 'info');
                    const setRes = await fetch('/gsheets/set-template', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: tplUrl }) });
                    const setPayload = await setRes.json().catch(() => ({}));
                    if (!setRes.ok || !setPayload.saved) { this.updateStickyMessage(sticky, 'Failed to set template.', 'error'); return; }
                    this.updateStickyMessage(sticky, 'Template set. Creating sub sheet...', 'success');
                    res = await fetch('/gsheets/create-subsheet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, title, templateType }) });
                    if (!res.ok) throw new Error('Failed to create sub sheet after setting template');
                } else {
                    throw new Error(payload.error || 'Failed to create sub sheet');
                }
            }
            await this.refreshGSubSheets();
            const payload = await res.json().catch(()=>({}));
            const finalTitle = payload.sheetTitle || title;
            this.gsSubsheetSelect.value = finalTitle;
            await this.refreshHeadersCheckboxes();
            if (sticky) { this.updateStickyMessage(sticky, 'Sub sheet created successfully.', 'success'); setTimeout(() => this.clearStickyMessage(sticky), 1500); sticky = null; }
            this.showMessage('Sub sheet created from template.', 'success');
        } catch (e) {
            if (sticky) { this.updateStickyMessage(sticky, 'Create sub sheet failed: ' + e.message, 'error'); setTimeout(() => this.clearStickyMessage(sticky), 1500); }
            this.showMessage('Create sub sheet failed: ' + e.message, 'error');
        } finally {
            this.gsAddSubsheetBtn.disabled = false;
            this.gsAddSubsheetBtn.textContent = originalText;
        }
    }

    async createSubsheetFromSnapshot() {
        const url = (this.gsUrlInput?.value || '').trim();
        if (!url) { this.showMessage('Enter the destination Google Sheet URL first.', 'error'); return; }
        const title = prompt('Enter new sub sheet title:');
        if (!title) return;
        try {
            const res = await fetch('/gsheets/create-subsheet-from-snapshot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, title }) });
            const payload = await res.json();
            if (!res.ok) throw new Error(payload.error || 'Failed to create from snapshot');
            await this.refreshGSubSheets();
            this.gsSubsheetSelect.value = title;
            await this.refreshHeadersCheckboxes();
            this.showMessage('Sub sheet created from saved snapshot.', 'success');
        } catch (e) {
            this.showMessage('Create from snapshot failed: ' + e.message, 'error');
        }
    }

    getSelectedHeaderNames() {
        const wrap = this.gsHeadersCheckboxes;
        const cbs = Array.from(wrap.querySelectorAll('input[type="checkbox"]'));
        return cbs.filter(cb => cb.checked).map(cb => cb.value);
    }

    async loadSessionsFromSheet(triggerRun = false) {
        const { url, title } = this.getGUrlAndTitle();
        if (!url || !title) { this.showMessage('Provide sheet URL and sub sheet.', 'error'); return; }
        const includeHeaders = this.getSelectedHeaderNames();
        const commentHeader = (this.gsCommentHeader?.value || '').trim();
        try {
            const res = await fetch('/gsheets/load-sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, sheetTitle: title, includeHeaders, commentHeader }) });
            if (!res.ok) throw new Error('Failed to load from sheet');
            const payload = await res.json();
            // Show selected headers as info (for confirmation)
            if (Array.isArray(payload.includedHeaders)) {
                const msg = payload.includedHeaders.length ? `Included: ${payload.includedHeaders.join(', ')}` : 'Included: none';
                this.showMessage(msg, 'success');
            }
            await fetch('/gsheets/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spreadsheetUrl: url, sheetTitle: title }) });
            if (triggerRun) {
                fetch('/runserver').catch(() => {});
                setTimeout(() => { this.loadLocalData(); }, 3000);
            }
        } catch (e) {
            this.showMessage('Load from sheet failed: ' + e.message, 'error');
        }
    }

    async populateSheetFromRedo() {
        const { url, title } = this.getGUrlAndTitle();
        if (!url || !title) { this.showMessage('Provide sheet URL and sub sheet.', 'error'); return; }
        // Gather mapping via a small prompt UI
        const redoHeader = prompt('Which column should store the Redo Ids? (default: "Redo Ids")', 'Redo Ids') || 'Redo Ids';
        const commentHeader = prompt('Which column should store the Comment? (default: "Comment from HI dashboard")', 'Comment from HI dashboard') || 'Comment from HI dashboard';
        const createMissing = confirm('Create missing columns if they do not exist? OK = Yes, Cancel = No');
        // Use current JSON editor content (unsaved content is used directly)
        let redoJson = [];
        const raw = (this.sessionEditorJsonTextarea?.value || '').trim();
        if (raw) {
            try { redoJson = JSON.parse(raw); } catch (e) { this.showMessage('Invalid Redo JSON: ' + e.message, 'error'); return; }
        }
        try {
            const res = await fetch('/gsheets/populate-from-redo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, sheetTitle: title, redoJson, redoIdHeader: redoHeader, commentHeader, createIfMissing: createMissing }) });
            if (!res.ok) throw new Error('Failed to populate sheet');
            await fetch('/gsheets/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spreadsheetUrl: url, sheetTitle: title }) });
            this.showMessage('Sheet updated from Redo JSON and local files saved.', 'success');
            // kick the usual flow
            fetch('/runserver').catch(() => {});
            setTimeout(() => { this.loadLocalData(); }, 3000);
        } catch (e) {
            this.showMessage('Populate from Redo failed: ' + e.message, 'error');
        }
    }

    // Warning modal methods
    isCurrentSessionChatGPT() {
        const session = this.filteredData[this.currentIndex];
        return session && session.extraction_type === 'chatgpt';
    }

    showWarningModal(apiName, apiType) {
        const sessionId = this.getCurrentSessionId();
        this.warningApiName.textContent = apiName;
        this.warningSessionId.textContent = sessionId;
        this.pendingApiCall = apiType; // Store which API to call after confirmation
        this.warningModal.classList.remove('hidden');
    }

    hideWarningModal() {
        this.warningModal.classList.add('hidden');
        this.pendingApiCall = null;
    }

    proceedWithWarning() {
        this.hideWarningModal();
        
        // Execute the original API call
        if (this.pendingApiCall === 'agent') {
            this.runAgentExtraction();
        } else if (this.pendingApiCall === 'qa') {
            this.runAutomatedQa();
        }
        
        this.pendingApiCall = null;
    }

    resetApiButtonStates() {
        // Check if we have stored responses for this session and update button states accordingly
        const sessionId = this.getCurrentSessionId();
        if (!sessionId) return;

        // Agent Extraction button
        const agentData = this.loadSessionData('agentExtraction');
        if (agentData) {
            this.agentMainBtn.querySelector('.btn-label').textContent = 'Show Agent Extraction Response';
            this.agentMainBtn.dataset.mode = 'show';
        } else {
            this.agentMainBtn.querySelector('.btn-label').textContent = 'Run Agent Extraction';
            this.agentMainBtn.dataset.mode = 'run';
        }

        // QA button
        const qaData = this.loadSessionData('automatedQa');
        if (qaData) {
            this.qaMainBtn.querySelector('.btn-label').textContent = 'Show Automated QA Response';
            this.qaMainBtn.dataset.mode = 'show';
        } else {
            this.qaMainBtn.querySelector('.btn-label').textContent = 'Run Automated QA Check';
            this.qaMainBtn.dataset.mode = 'run';
        }

        // Paddle OCR button - always reset to run mode when switching sessions
        this.paddleMainBtn.querySelector('.btn-label').textContent = 'Run Paddle OCR';
        this.paddleMainBtn.dataset.mode = 'run';
    }

    updateBadges(session) {
        // Extraction type badge
        const failed = String(session.status || '').toLowerCase() === 'failed';
        this.extractionTypeBadge.textContent = failed ? 'FAILED' : (session.extraction_type || 'unknown');
        this.extractionTypeBadge.className = failed ? 'badge extraction-failed' : `badge extraction-${session.extraction_type || 'unknown'}`;
        
        // QA status badge
        let qaStatus = 'unknown';
        if (session.hiAgentData.hiAgentData && session.hiAgentData.hiAgentData.qaCheckAgent) {
            qaStatus = session.hiAgentData.hiAgentData.qaCheckAgent.qa_pass ? 'pass' : 'fail';
        }
        
        this.qaStatusBadge.textContent = `QA ${qaStatus.toUpperCase()}`;
        this.qaStatusBadge.className = `badge qa-${qaStatus}`;
    }

    updateDownloadSection(session) {
        // Always show comment and redo badges, regardless of URL availability
            const commentHtml = (session.comment || '').toString();
            this.downloadUrl.classList.add('comment-wrapper');
            this.downloadUrl.innerHTML = commentHtml ? `<div class="comment-box">${commentHtml}</div>` : '';

            this.redoBadges.replaceChildren();
            const redo = Array.isArray(session.redoid) ? session.redoid : [];
            redo.forEach(id => {
                const chip = document.createElement('span');
                chip.className = 'redo-badge';
                chip.textContent = id;
                if (id === session.session) chip.classList.add('active');
                this.redoBadges.appendChild(chip);
            });

        // Handle link / viewer state separately
        if (session.url_location) {
            this.downloadLink.href = session.url_location;
            this.downloadLink.style.display = 'inline-flex';
            this.currentPdfUrl = session.url_location;
            this.viewPdfBtn.disabled = false;
            this.viewPdfBtn.style.opacity = '1';
        } else {
            this.downloadLink.href = '#';
            this.downloadLink.style.display = 'none';
            if (!commentHtml && redo.length === 0) {
            this.downloadUrl.textContent = 'No download URL available';
            this.downloadUrl.classList.remove('comment-wrapper');
            }
            this.currentPdfUrl = '';
            this.viewPdfBtn.disabled = true;
            this.viewPdfBtn.style.opacity = '0.5';
        }
    }

    updateJsonSection(element, data) {
        if (data) {
            element.textContent = JSON.stringify(data, null, 2);
            this.highlightJson(element);
        } else {
            element.textContent = 'No data available';
        }
    }

    highlightJson(element) {
        let content = element.textContent;
        
        // Simple JSON syntax highlighting
        content = content
            .replace(/"([^"]+)":/g, '<span class="json-key">"$1":</span>')
            .replace(/: "([^"]+)"/g, ': <span class="json-string">"$1"</span>')
            .replace(/: (\d+)/g, ': <span class="json-number">$1</span>')
            .replace(/: (true|false)/g, ': <span class="json-boolean">$1</span>');
        
        element.innerHTML = content;
    }

    updateNavigationButtons() {
        this.prevBtn.disabled = this.currentIndex <= 0;
        this.nextBtn.disabled = this.currentIndex >= this.filteredData.length - 1;
    }

    updateSessionInfo() {
        this.currentSession.textContent = this.filteredData.length > 0 ? this.currentIndex + 1 : 0;
        this.totalSessions.textContent = this.filteredData.length;
    }

    updateSessionCount() {
        this.sessionCount.textContent = this.data.length;
    }

    showLoadingMessage() {
        this.loadingMessage.style.display = 'block';
        this.sessionContainer.style.display = 'none';
        this.errorMessage.style.display = 'none';
    }

    showError(message) {
        this.errorText.textContent = message;
        this.errorMessage.style.display = 'block';
        this.sessionContainer.style.display = 'none';
        this.loadingMessage.style.display = 'none';
    }

    showMessage(message, type = 'info') {
        // Create a temporary message element
        const messageEl = document.createElement('div');
        messageEl.className = `message message-${type}`;
        
        // Choose icon and color based on type
        let icon = 'fas fa-info-circle';
        let bgColor = '#667eea';
        
        if (type === 'success') {
            icon = 'fas fa-check-circle';
            bgColor = '#48bb78';
        } else if (type === 'warning') {
            icon = 'fas fa-exclamation-triangle';
            bgColor = '#ed8936';
        } else if (type === 'error') {
            icon = 'fas fa-times-circle';
            bgColor = '#e53e3e';
        }
        
        messageEl.innerHTML = `<i class="${icon}"></i> ${message}`;
        messageEl.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${bgColor};
            color: white;
            padding: 15px 20px;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            z-index: 1000;
            animation: slideInRight 0.3s ease;
        `;
        
        document.body.appendChild(messageEl);
        
        setTimeout(() => {
            messageEl.style.animation = 'slideOutRight 0.3s ease';
            setTimeout(() => messageEl.remove(), 300);
        }, 3000);
    }

    // Sticky notifications (manual clear/update)
    showStickyMessage(message, type = 'info') {
        const el = document.createElement('div');
        el.className = `message message-${type}`;
        let icon = 'fas fa-info-circle';
        let bgColor = '#667eea';
        if (type === 'success') { icon = 'fas fa-check-circle'; bgColor = '#48bb78'; }
        else if (type === 'warning') { icon = 'fas fa-exclamation-triangle'; bgColor = '#ed8936'; }
        else if (type === 'error') { icon = 'fas fa-times-circle'; bgColor = '#e53e3e'; }
        el.innerHTML = `<i class="${icon}"></i> ${message}`;
        el.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${bgColor};
            color: white;
            padding: 15px 20px;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            z-index: 1000;
        `;
        document.body.appendChild(el);
        return el;
    }

    updateStickyMessage(el, message, type = 'info') {
        if (!el) return;
        let icon = 'fas fa-info-circle';
        let bgColor = '#667eea';
        if (type === 'success') { icon = 'fas fa-check-circle'; bgColor = '#48bb78'; }
        else if (type === 'warning') { icon = 'fas fa-exclamation-triangle'; bgColor = '#ed8936'; }
        else if (type === 'error') { icon = 'fas fa-times-circle'; bgColor = '#e53e3e'; }
        el.innerHTML = `<i class="${icon}"></i> ${message}`;
        el.style.background = bgColor;
    }

    clearStickyMessage(el) {
        if (!el) return;
        try { el.remove(); } catch(_) {}
    }

    hideMessages() {
        this.loadingMessage.style.display = 'none';
        this.errorMessage.style.display = 'none';
    }

    setupDragAndDrop() {
        // Drag and drop for the entire PDF viewer section
        const dropTargets = [this.pdfViewerSection, this.pdfDropZone, this.pdfViewerContainer];
        
        dropTargets.forEach(target => {
            target.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.showDropZoneHighlight(true);
            });

            target.addEventListener('dragleave', (e) => {
                e.preventDefault();
                e.stopPropagation();
                // Only hide highlight if leaving the main container
                if (!this.pdfViewerSection.contains(e.relatedTarget)) {
                    this.showDropZoneHighlight(false);
                }
            });

            target.addEventListener('drop', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.showDropZoneHighlight(false);
                
                const files = e.dataTransfer.files;
                if (files.length > 0) {
                    this.handleDroppedPdf(files[0]);
                }
            });
        });

        // Click on drop zone to open file browser
        this.pdfDropZone.addEventListener('click', () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.pdf';
            input.onchange = (e) => {
                if (e.target.files.length > 0) {
                    this.handleDroppedPdf(e.target.files[0]);
                }
            };
            input.click();
        });
    }

    showDropZoneHighlight(show) {
        if (show) {
            this.pdfDropZone.style.borderColor = '#667eea';
            this.pdfDropZone.style.backgroundColor = 'rgba(102, 126, 234, 0.1)';
            this.pdfDropZone.style.transform = 'scale(1.02)';
        } else {
            this.pdfDropZone.style.borderColor = '#e2e8f0';
            this.pdfDropZone.style.backgroundColor = 'rgba(247, 250, 252, 0.8)';
            this.pdfDropZone.style.transform = 'scale(1)';
        }
    }

    async handleDroppedPdf(file) {
        if (file.type !== 'application/pdf') {
            this.showMessage('Please drop a PDF file', 'error');
            return;
        }

        // Show PDF viewer section if not already shown
        if (!this.isPdfViewerOpen) {
            this.viewPdfBtn.style.display = 'none';
            this.closePdfBtn.style.display = 'inline-flex';
            this.isPdfViewerOpen = true;
        }

        // Load the PDF
        this.showPdfLoader('Loading dropped PDF...');
        
        setTimeout(() => {
            const fileURL = URL.createObjectURL(file);
            this.pdfViewer.src = fileURL;
            this.hidePdfLoader();
            this.hideDropZone();
            this.pdfViewer.style.display = 'block';
            this.pdfError.style.display = 'none';
            
            this.showMessage(`PDF "${file.name}" loaded successfully!`, 'success');
            
            // Cache the file
            const session = this.filteredData[this.currentIndex];
            if (session) {
                this.cacheFile(session.session, file);
            }
        }, 1000);
    }

    showDropZone() {
        this.pdfDropZone.style.display = 'flex';
        this.pdfViewer.style.display = 'none';
        this.pdfError.style.display = 'none';
    }

    hideDropZone() {
        this.pdfDropZone.style.display = 'none';
    }

    clearPreviousPdf() {
        // Clear any existing PDF
        this.pdfViewer.src = '';
        this.pdfViewer.style.display = 'none';
        
        // Hide any error messages
        this.pdfError.style.display = 'none';
        
        // Hide any loading indicators
        this.hidePdfLoader();
        
        // Clear any cached URLs
        this.currentPdfUrl = '';
        
        // Ensure drop zone is properly shown
        this.hideDropZone(); // First hide to ensure clean state
        this.showDropZone(); // Then show it properly
    }

    initializeResizeHandlers() {
        // Add keyboard shortcuts for PDF panel
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey || e.metaKey) {
                switch(e.key) {
                    case '0':
                        e.preventDefault();
                        this.togglePdfPanel();
                        break;
                }
            }
        });
    }

    initializeStickyScroll() {
        // Create intersection observer to detect when content reaches top
        const observerOptions = {
            root: null, // Use viewport as root
            rootMargin: '0px',
            threshold: [0, 1]
        };

        this.contentObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                const mainWrapper = this.mainContentWrapper;
                
                if (entry.isIntersecting && entry.intersectionRatio < 1) {
                    // Content is partially visible, becoming sticky
                    if (!mainWrapper.classList.contains('sticky')) {
                        mainWrapper.classList.add('sticky');
                        // Add placeholder to maintain page height
                        this.addStickyPlaceholder();
                    }
                } else if (entry.intersectionRatio === 1) {
                    // Content is fully visible, remove sticky
                    if (mainWrapper.classList.contains('sticky')) {
                        mainWrapper.classList.remove('sticky');
                        this.removeStickyPlaceholder();
                    }
                }
            });
        }, observerOptions);

        // Start observing the session container
        if (this.sessionContainer) {
            this.contentObserver.observe(this.sessionContainer);
        }
    }

    addStickyPlaceholder() {
        if (!this.stickyPlaceholder) {
            this.stickyPlaceholder = document.createElement('div');
            this.stickyPlaceholder.className = 'sticky-placeholder';
            this.stickyPlaceholder.style.height = '100vh';
            this.stickyPlaceholder.style.width = '100%';
            this.mainContentWrapper.parentNode.insertBefore(this.stickyPlaceholder, this.mainContentWrapper.nextSibling);
        }
    }

    removeStickyPlaceholder() {
        if (this.stickyPlaceholder) {
            this.stickyPlaceholder.remove();
            this.stickyPlaceholder = null;
        }
    }



    togglePdfPanel() {
        if (this.rightPdfPanel.classList.contains('hidden')) {
            this.showPdfPanel();
        } else {
            this.hidePdfPanel();
        }
    }

    showPdfPanel() {
        this.rightPdfPanel.classList.remove('hidden');
        this.mainContentWrapper.classList.remove('pdf-hidden');
        this.togglePdfBtn.innerHTML = '<i class="fas fa-compress"></i>';
        this.togglePdfBtn.title = 'Hide PDF Panel';
    }

    hidePdfPanel() {
        this.rightPdfPanel.classList.add('hidden');
        this.mainContentWrapper.classList.add('pdf-hidden');
        this.togglePdfBtn.innerHTML = '<i class="fas fa-expand"></i>';
        this.togglePdfBtn.title = 'Show PDF Panel';
    }

    // PDF Viewer Methods
    async openPdfViewer() {
        const session = this.filteredData[this.currentIndex];
        if (!session) {
            this.showMessage('No session data available', 'error');
            return;
        }

        // Show PDF panel if hidden
        this.showPdfPanel();

        // Clear any previous PDF and reset to drop zone
        this.clearPreviousPdf();
        this.showDropZone(); // Show drop zone for new upload
        this.viewPdfBtn.style.display = 'none';
        this.closePdfBtn.style.display = 'inline-flex';
        this.isPdfViewerOpen = true;
        
        // Show message that drag & drop is ready
        this.showMessage('PDF viewer ready. Drag & drop your PDF file here.', 'info');
    }

    async handleInMemoryPdf(event) {
        // If we have a PDF URL, fetch via proxy and stream to viewer instead of downloading
        const pdfUrl = (this.currentPdfUrl || this.downloadLink?.href || '').trim();
        if (!pdfUrl || pdfUrl === '#') return; // fallback to default if truly absent
        event.preventDefault();
        try {
            // Ensure viewer panel visible
            this.showPdfPanel();
            this.clearPreviousPdf();
            this.showDropZone();
            this.isPdfViewerOpen = true;
            this.viewPdfBtn.style.display = 'none';
            this.closePdfBtn.style.display = 'inline-flex';
            this.showPdfLoader('Fetching PDF…');

            const resp = await fetch(`/proxy-pdf?url=${encodeURIComponent(pdfUrl)}`);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const blob = await resp.blob();
            const blobUrl = URL.createObjectURL(blob);
            this.pdfViewer.src = blobUrl;
            this.hidePdfLoader();
            this.hideDropZone();
            this.pdfViewer.style.display = 'block';

            // Cleanup when closing viewer or navigating
            const revoke = () => URL.revokeObjectURL(blobUrl);
            this.closePdfBtn.addEventListener('click', revoke, { once: true });
            window.addEventListener('beforeunload', revoke, { once: true });
        } catch (e) {
            this.hidePdfLoader();
            this.handlePdfLoadError();
            this.showMessage('Failed to fetch PDF for inline viewing.', 'error');
        }
    }

    closePdfViewer() {
        this.viewPdfBtn.style.display = 'inline-flex';
        this.closePdfBtn.style.display = 'none';
        this.isPdfViewerOpen = false;
        
        // Clear previous PDF completely
        this.clearPreviousPdf();
        this.showDropZone(); // Show drop zone when closing
        
        // Don't hide the panel, just reset the content
    }

    async loadPdfFromUrl(url) {
        try {
            // Try direct URL first
            this.pdfViewer.src = url + '#toolbar=0&view=FitH';
            
            // Set up success handling
            this.pdfViewer.onload = () => {
                this.hidePdfLoader();
                this.hideDropZone();
                this.pdfViewer.style.display = 'block';
                this.showMessage('PDF loaded successfully!', 'success');
            };
            
            // Set up error handling
            this.pdfViewer.onerror = () => {
                this.hidePdfLoader();
                this.handlePdfLoadError();
            };
            
            // Fallback timeout - if PDF doesn't load in 10 seconds, show error
            setTimeout(() => {
                if (this.pdfViewer.src && this.pdfViewer.style.display === 'none') {
                    this.hidePdfLoader();
                    this.handlePdfLoadError();
                }
            }, 10000);
            
        } catch (error) {
            this.hidePdfLoader();
            this.handlePdfLoadError();
        }
    }

    handlePdfLoadError() {
        this.pdfViewer.style.display = 'none';
        this.showDropZone(); // Show drop zone when URL fails
        this.pdfError.style.display = 'none'; // Hide error message in favor of drop zone
        
        // Show a helpful message
        this.showMessage('PDF URL failed to load. You can drag & drop your PDF file now.', 'info');
    }

    tryLocalPdfFirst(sessionId) {
        this.hidePdfLoader();
        this.pdfViewer.style.display = 'none';
        this.pdfError.style.display = 'flex';
        
        // Show local file browser immediately with auto-click
        this.pdfError.innerHTML = `
            <div style="text-align: center;">
                <i class="fas fa-folder-open" style="font-size: 3rem; color: #667eea; margin-bottom: 15px;"></i>
                <h3 style="color: #2d3748; margin-bottom: 10px;">Select ${sessionId}.pdf</h3>
                <p style="color: #4a5568; margin-bottom: 15px;">
                    Click below to browse for your PDF file:
                </p>
                <input type="file" id="localPdfInput" accept=".pdf" 
                       style="padding: 15px 25px; border: 2px solid #667eea; border-radius: 8px; 
                              background: #f7fafc; cursor: pointer; font-size: 1.1rem;
                              color: #2d3748; margin: 10px; min-width: 200px;">
                <div style="margin-top: 15px; font-size: 0.9rem; color: #718096;">
                    <p><strong>Expected file:</strong> ${sessionId}.pdf</p>
                    <p><strong>Expected location:</strong> Downloads folder</p>
                </div>
            </div>
        `;
        
        // Auto-focus and trigger click on file input
        const newInput = this.pdfError.querySelector('#localPdfInput');
        newInput.addEventListener('change', (e) => this.handleLocalPdfLoad(e));
        
        // Auto-click the file input to open dialog immediately
        setTimeout(() => {
            newInput.click();
        }, 500);
    }

    tryLocalPdfPath(sessionId) {
        // This method is now replaced by tryLocalPdfFirst
        this.tryLocalPdfFirst(sessionId);
    }

    handleLocalPdfLoad(event) {
        const file = event.target.files[0];
        if (!file || file.type !== 'application/pdf') {
            this.showMessage('Please select a valid PDF file', 'error');
            return;
        }

        // Ensure PDF viewer is in open state
        if (!this.isPdfViewerOpen) {
            this.viewPdfBtn.style.display = 'none';
            this.closePdfBtn.style.display = 'inline-flex';
            this.isPdfViewerOpen = true;
        }

        // Show loading for local file
        this.showPdfLoader('Loading local PDF file...');
        
        setTimeout(() => {
            const fileURL = URL.createObjectURL(file);
            this.pdfViewer.src = fileURL;
            this.hidePdfLoader();
            this.hideDropZone();
            this.pdfViewer.style.display = 'block';
            this.pdfError.style.display = 'none';
            
            this.showMessage('Local PDF loaded successfully!', 'success');
        }, 600); // Small delay to show loader
    }



    // Helper methods
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    async checkPdfAccessibility(url) {
        try {
            console.log('Checking PDF accessibility for:', url);
            
            // Try a HEAD request first to check if the resource exists
            const response = await fetch(url, { 
                method: 'HEAD',
                mode: 'no-cors' // Allow cross-origin requests
            });
            
            // If HEAD request works, the document is likely accessible
            return true;
        } catch (error) {
            console.log('HEAD request failed, trying GET request...');
            
            // Fallback: try a GET request with a timeout
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout
                
                const response = await fetch(url, {
                    method: 'GET',
                    signal: controller.signal,
                    mode: 'no-cors'
                });
                
                clearTimeout(timeoutId);
                return true;
            } catch (fetchError) {
                console.log('PDF accessibility check failed:', fetchError);
                return false;
            }
        }
    }

    showPdfLoader(message) {
        // Hide other elements
        this.pdfViewer.style.display = 'none';
        this.pdfError.style.display = 'none';
        
        // Create or update loader
        let loader = this.pdfViewer.parentElement.querySelector('.pdf-loader');
        if (!loader) {
            loader = document.createElement('div');
            loader.className = 'pdf-loader';
            this.pdfViewer.parentElement.appendChild(loader);
        }
        
        loader.style.display = 'flex';
        loader.innerHTML = `
            <div class="loader-content">
                <div class="spinner"></div>
                <p class="loader-message">${message}</p>
                <div class="loader-progress">
                    <div class="progress-bar"></div>
                </div>
            </div>
        `;
        
        // Animate progress bar
        const progressBar = loader.querySelector('.progress-bar');
        if (progressBar) {
            progressBar.style.animation = 'progressAnimation 2s ease-in-out infinite';
        }
    }

    hidePdfLoader() {
        const loader = this.pdfViewer.parentElement.querySelector('.pdf-loader');
        if (loader) {
            loader.style.display = 'none';
        }
    }

    async tryAllPdfSources(session) {
        const sessionId = session.session;
        
        // Method 1: Try to automatically access local file
        this.showPdfLoader('Searching for local PDF...');
        if (await this.tryAutoLocalFile(sessionId)) {
            return;
        }
        
        // Method 2: Try remote URL if available
        if (session.url_location) {
            this.showPdfLoader('Trying remote URL...');
            if (await this.tryRemoteUrl(session.url_location)) {
                return;
            }
        }
        
        // Method 3: Create drag and drop interface
        this.showPdfLoader('Setting up automatic file detection...');
        this.setupAutomaticFileDetection(sessionId);
    }

    async tryLocalFilePath(sessionId) {
        try {
            const paths = [
                `file:///C:/Users/nitis/Downloads/${sessionId}.pdf`,
                `file://localhost/C:/Users/nitis/Downloads/${sessionId}.pdf`,
                `../../../Downloads/${sessionId}.pdf`,
                `file:///Users/nitis/Downloads/${sessionId}.pdf`
            ];
            
            for (const path of paths) {
                try {
                    this.pdfViewer.src = path;
                    await this.delay(500);
                    
                    // Check if it loaded
                    if (this.pdfViewer.contentDocument || this.pdfViewer.contentWindow.document.readyState === 'complete') {
                        this.hidePdfLoader();
                        this.pdfViewer.style.display = 'block';
                        this.showMessage('Local PDF loaded successfully!', 'success');
                        return true;
                    }
                } catch (e) {
                    console.log(`Failed path: ${path}`);
                }
            }
        } catch (error) {
            console.log('Local file path method failed');
        }
        return false;
    }

    async tryRemoteUrl(url) {
        try {
            this.pdfViewer.src = url + '#toolbar=0&view=FitH';
            
            return new Promise((resolve) => {
                const timeout = setTimeout(() => {
                    resolve(false);
                }, 3000);
                
                this.pdfViewer.onload = () => {
                    clearTimeout(timeout);
                    this.hidePdfLoader();
                    this.pdfViewer.style.display = 'block';
                    this.showMessage('Remote PDF loaded successfully!', 'success');
                    resolve(true);
                };
                
                this.pdfViewer.onerror = () => {
                    clearTimeout(timeout);
                    resolve(false);
                };
            });
        } catch (error) {
            return false;
        }
    }

    async tryLocalServer(sessionId) {
        try {
            const serverUrl = `/pdf/${sessionId}.pdf`;
            const response = await fetch(serverUrl);
            
            if (response.ok) {
                const blob = await response.blob();
                const blobUrl = URL.createObjectURL(blob);
                this.pdfViewer.src = blobUrl;
                this.hidePdfLoader();
                this.pdfViewer.style.display = 'block';
                this.showMessage('PDF loaded successfully!', 'success');
                return true;
            }
        } catch (error) {
            console.log('Local server method failed:', error);
        }
        return false;
    }

    async tryAutoLocalFile(sessionId) {
        try {
            // Method 1: Try to fetch PDF as binary from local server paths
            const localPaths = [
                `http://localhost:8080/${sessionId}.pdf`,
                `http://127.0.0.1:8080/${sessionId}.pdf`,
                `http://localhost:3000/${sessionId}.pdf`,
                `http://127.0.0.1:3000/${sessionId}.pdf`
            ];
            
            for (const url of localPaths) {
                try {
                    console.log(`Trying to fetch PDF from: ${url}`);
                    const response = await fetch(url, { 
                        method: 'GET',
                        mode: 'cors'
                    });
                    
                    if (response.ok) {
                        const arrayBuffer = await response.arrayBuffer();
                        const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
                        const blobUrl = URL.createObjectURL(blob);
                        
                        this.pdfViewer.src = blobUrl;
                        this.hidePdfLoader();
                        this.pdfViewer.style.display = 'block';
                        this.showMessage('PDF loaded automatically from local server!', 'success');
                        return true;
                    }
                } catch (e) {
                    console.log(`Failed to fetch from ${url}:`, e);
                }
            }

            // Method 2: Try direct file protocol with binary loading
            const filePaths = [
                `file:///C:/Users/nitis/Downloads/${sessionId}.pdf`
            ];
            
            for (const filePath of filePaths) {
                try {
                    console.log(`Trying file protocol: ${filePath}`);
                    const response = await fetch(filePath);
                    if (response.ok) {
                        const arrayBuffer = await response.arrayBuffer();
                        const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
                        const blobUrl = URL.createObjectURL(blob);
                        
                        this.pdfViewer.src = blobUrl;
                        this.hidePdfLoader();
                        this.pdfViewer.style.display = 'block';
                        this.showMessage('PDF loaded automatically!', 'success');
                        return true;
                    }
                } catch (e) {
                    console.log(`Failed to fetch via file protocol: ${filePath}`, e);
                }
            }

            // Method 3: Use IndexedDB cache
            const cachedFile = await this.getCachedFile(sessionId);
            if (cachedFile) {
                return true;
            }

        } catch (error) {
            console.log('Auto local file access failed:', error);
        }
        return false;
    }

    async getDownloadsFolder() {
        // Try to get Downloads folder handle
        try {
            const dirHandle = await window.showDirectoryPicker({
                id: 'downloads',
                startIn: 'downloads'
            });
            return dirHandle;
        } catch (e) {
            return null;
        }
    }

    async findFileInDirectory(dirHandle, fileName) {
        try {
            for await (const [name, handle] of dirHandle.entries()) {
                if (name === fileName && handle.kind === 'file') {
                    return handle;
                }
            }
        } catch (e) {
            console.log('Directory search failed:', e);
        }
        return null;
    }

    async checkRecentFiles(sessionId) {
        // Check browser's recent file access
        try {
            const expectedFileName = `${sessionId}.pdf`;
            
            // Use a hidden input to check if file is accessible
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.pdf';
            input.style.display = 'none';
            
            // Try to set default filename (doesn't work but worth trying)
            input.setAttribute('data-expected', expectedFileName);
            
            return false; // Browser security prevents auto-access
        } catch (e) {
            return false;
        }
    }

    async getCachedFile(sessionId) {
        try {
            // Check IndexedDB for previously selected file
            const db = await this.openFileCache();
            const transaction = db.transaction(['files'], 'readonly');
            const store = transaction.objectStore('files');
            const request = store.get(sessionId);
            
            return new Promise((resolve) => {
                request.onsuccess = () => {
                    if (request.result && request.result.file) {
                        const fileURL = URL.createObjectURL(request.result.file);
                        this.pdfViewer.src = fileURL;
                        this.hidePdfLoader();
                        this.pdfViewer.style.display = 'block';
                        this.showMessage('PDF loaded from cache!', 'success');
                        resolve(true);
                    } else {
                        resolve(false);
                    }
                };
                request.onerror = () => resolve(false);
            });
        } catch (e) {
            return false;
        }
    }

    async openFileCache() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('PDFCache', 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains('files')) {
                    db.createObjectStore('files', { keyPath: 'sessionId' });
                }
            };
        });
    }

    setupAutomaticFileDetection(sessionId) {
        this.hidePdfLoader();
        this.pdfViewer.style.display = 'none';
        this.pdfError.style.display = 'flex';
        
        this.pdfError.innerHTML = `
            <div style="text-align: center; padding: 40px;">
                <i class="fas fa-file-pdf" style="font-size: 3rem; color: #e53e3e; margin-bottom: 15px;"></i>
                <h3 style="color: #2d3748; margin-bottom: 15px;">Select PDF File</h3>
                <p style="color: #4a5568; margin-bottom: 20px;">
                    Looking for: <strong>${sessionId}.pdf</strong>
                </p>
                
                <button id="selectFileBtn" style="
                    background: linear-gradient(135deg, #667eea, #764ba2);
                    color: white; border: none; padding: 15px 30px; 
                    border-radius: 10px; cursor: pointer; font-size: 1.1rem;
                    transition: all 0.2s ease; margin-bottom: 20px;
                    box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
                ">
                    <i class="fas fa-folder-open"></i> Select ${sessionId}.pdf
                </button>

                <div style="margin-top: 20px; font-size: 0.9rem; color: #718096;">
                    <p><strong>Expected location:</strong> Downloads folder</p>
                    <p><strong>File should be named:</strong> ${sessionId}.pdf</p>
                </div>
            </div>
        `;

        // Set up file selection
        const selectBtn = this.pdfError.querySelector('#selectFileBtn');

        // Browse button with auto-click
        selectBtn.addEventListener('click', () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.pdf';
            input.onchange = (e) => {
                if (e.target.files.length > 0) {
                    this.handleDroppedFile(e.target.files[0], sessionId);
                }
            };
            input.click();
        });

        // Auto-click after a short delay (commented out for now)
        // setTimeout(() => {
        //     selectBtn.click();
        // }, 1000);
    }

    async handleDroppedFile(file, sessionId) {
        if (file.type !== 'application/pdf') {
            this.showMessage('Please select a PDF file', 'error');
            return;
        }

        // Check if filename matches expected
        const expectedName = `${sessionId}.pdf`;
        if (file.name !== expectedName) {
            const proceed = confirm(`File name is "${file.name}" but expected "${expectedName}". Proceed anyway?`);
            if (!proceed) return;
        }

        // Cache the file for future use
        await this.cacheFile(sessionId, file);

        // Load the PDF
        this.showPdfLoader('Loading PDF...');
        setTimeout(() => {
            const fileURL = URL.createObjectURL(file);
            this.pdfViewer.src = fileURL;
            this.hidePdfLoader();
            this.pdfViewer.style.display = 'block';
            this.pdfError.style.display = 'none';
            this.showMessage('PDF loaded successfully!', 'success');
        }, 1000);
    }

    async cacheFile(sessionId, file) {
        try {
            const db = await this.openFileCache();
            const transaction = db.transaction(['files'], 'readwrite');
            const store = transaction.objectStore('files');
            
            // Store file reference (note: actual file can't be stored permanently)
            store.put({
                sessionId: sessionId,
                fileName: file.name,
                fileSize: file.size,
                lastModified: file.lastModified,
                cached: Date.now()
            });
        } catch (e) {
            console.log('File caching failed:', e);
        }
    }
}

// Add CSS animations
const animationStyle = document.createElement('style');
animationStyle.textContent = `
    @keyframes pulse {
        0% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.1); opacity: 0.7; }
        100% { transform: scale(1); opacity: 1; }
    }
`;
document.head.appendChild(animationStyle);

// Utility function for copying JSON to clipboard
function copyToClipboard(elementId) {
    const element = document.getElementById(elementId);
    const text = element.textContent;
    
    navigator.clipboard.writeText(text).then(() => {
        // Show success message
        const btn = element.parentElement.querySelector('.copy-btn');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-check"></i> Copied!';
        btn.style.background = '#48bb78';
        
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.style.background = '#4a5568';
        }, 2000);
    }).catch(err => {
        console.error('Failed to copy text: ', err);
        alert('Failed to copy to clipboard');
    });
}

// Add CSS animations for messages
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    @keyframes slideOutRight {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
`;
document.head.appendChild(style);

// Logout function
async function logout() {
    try {
        await fetch('/logout', { method: 'POST' });
        window.location.href = '/login.html';
    } catch (error) {
        console.error('Logout failed');
        // Still redirect to login even if logout fails
        window.location.href = '/login.html';
    }
}

// Load current user info
async function loadUserInfo() {
    try {
        const response = await fetch('/api/user-info');
        if (response.ok) {
            const user = await response.json();
            const userElement = document.getElementById('currentUser');
            if (userElement) {
                userElement.textContent = user.username;
            }
        }
    } catch (error) {
        console.error('Failed to load user info');
    }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    new SessionDataViewer();
    loadUserInfo(); // Load user info for header
});