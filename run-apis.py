"""
Utility helpers and a lightweight local HTTP bridge to call DIRO APIs from Python.

Run this file to start a local server that your web UI can call instead of
calling the DIRO APIs directly from the browser. This avoids CORS/auth issues.

Environment variables (optional):
  - DIRO_AUTH_TOKEN: Bearer token string (with or without the 'Bearer ' prefix)
  - API_URL: defaults to 'https://api.diro.io'
  - URL_PADDLEOCR: defaults to 'https://proc.diro.io/pdfOCR/paddleOCRExtractedPDF'
  - PDF_UTILITY_DIR: defaults to 'C:/Users/nitis/Downloads/utility'
  - PORT: defaults to 5005
"""

from __future__ import annotations
from dotenv import load_dotenv
import os
# check if secrets.env exists
env_name = os.path.join(os.path.dirname(__file__), 'secrets.env')
if not os.path.exists(env_name):
    print("secrets.env not found")
    exit(1)
load_dotenv(env_name)
import io
import json
from dataclasses import dataclass
from typing import Any, Dict, Optional

import requests
from flask import Flask, jsonify, request, send_file, send_from_directory, redirect, url_for, session as flask_session
from flask_cors import CORS
from functools import wraps
import datetime
import re

# Google Sheets / Drive
try:
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
except Exception:
    service_account = None
    build = None

# Couchbase config for stats query runner
try:
    import couchbaseconfig as cbconf
except Exception as _e:
    cbconf = None

print(os.getenv("ENVIRONMENT"))
if os.getenv("ENVIRONMENT") == "stage1":
    API_BASE = os.getenv("API_URL_stage1")
elif os.getenv("ENVIRONMENT") == "stage2":
    API_BASE = os.getenv("API_URL_stage2")
elif os.getenv("ENVIRONMENT") == "prod":
    API_BASE = os.getenv("API_URL_prod")

DIRO_AGENT_URL = f"{API_BASE}/gpt_calls/agentExtraction"
DIRO_QA_URL = f"{API_BASE}/gpt_calls/automatedQaCheck"
PADDLE_OCR_URL = os.getenv("URL_PADDLEOCR")
PDF_UTILITY_DIR = os.getenv("PDF_UTILITY_DIR", r"C:\\Users\\nitis\\Downloads\\utility")
session_txt_path = os.path.join(os.path.dirname(__file__), 'session_ids.txt')
json_path = os.path.join(os.path.dirname(__file__), 'session_data_results.json')
session_json_path = os.path.join(os.path.dirname(__file__), 'session_ids.json')
gs_state_path = os.path.join(os.path.dirname(__file__), 'config', 'gsheets_state.json')
sheet_template_path = os.path.join(os.path.dirname(__file__), 'config', 'sheet_template.json')
gs_mappings_path = os.path.join(os.path.dirname(__file__), 'config', 'gsheets_mappings.json')

def _ensure_dir(path: str) -> None:
    d = os.path.dirname(path)
    if d and not os.path.exists(d):
        os.makedirs(d, exist_ok=True)

def _load_json_file(path: str, default):
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default

def _save_json_file(path: str, payload) -> None:
    _ensure_dir(path)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)

def _ensure_mappings() -> Dict[str, Any]:
    data = _load_json_file(gs_mappings_path, {})
    if not isinstance(data, dict):
        data = {}
    return data

def _format_auth_header(token: Optional[str]) -> str:
    token = token or os.getenv("DIRO_AUTH_TOKEN")
    if not token:
        return ""
    return token if token.lower().startswith("bearer ") else f"Bearer {token}"
@dataclass
class DiroAuth:
    bearer_token: Optional[str] = None

    def headers(self) -> Dict[str, str]:
        header = _format_auth_header(self.bearer_token)
        return {"Authorization": header} if header else {}


def run_agent_extraction(docid: str, template: Optional[str], checkfors3: bool, get_reason: bool, auth: DiroAuth) -> Dict[str, Any]:
    data = {
        "docid": (None, docid),
        "checkfors3": (None, str(checkfors3).lower()),
        "get_reason": (None, str(get_reason).lower()),
    }
    if template:
        data["template"] = (None, template)

    resp = requests.post(DIRO_AGENT_URL, headers=auth.headers(), files=data, timeout=120)
    resp.raise_for_status()
    try:
        return resp.json()
    except Exception:
        return {"raw": resp.text}


def run_automated_qa(sessionid: str, extractedfields: Dict[str, Any], auth: DiroAuth) -> Dict[str, Any]:
    payload = {"sessionid": sessionid, "extractedfields": extractedfields}
    headers = {**auth.headers(), "Content-Type": "application/json"}
    resp = requests.post(DIRO_QA_URL, headers=headers, data=json.dumps(payload), timeout=120)
    resp.raise_for_status()
    try:
        return resp.json()
    except Exception:
        return {"raw": resp.text}


def run_paddle_ocr(sessionid: str, pdf_path: str) -> bytes:
    with open(pdf_path, "rb") as f:
        files = {
            "sessionid": (None, sessionid),
            "file": (os.path.basename(pdf_path), f, "application/pdf"),
        }
        resp = requests.post(PADDLE_OCR_URL, files=files, timeout=240)
        resp.raise_for_status()
        return resp.content


# ---- Flask bridge ----
app = Flask(__name__, static_folder='.', static_url_path='')
app.secret_key = os.getenv('SECRET_KEY', 'your-secret-key-change-in-production')
CORS(app, resources={r"/*": {"origins": "*"}})

# Initialize user manager
try:
    from auth_manager import UserManager, check_access
    user_manager = UserManager()
    app.config['USER_MANAGER'] = user_manager
except ImportError as e:
    print(f"Warning: Authentication disabled due to import error: {e}")
    user_manager = None
# Register DB Dashboard blueprint now that USER_MANAGER is available
try:
    from db_dashboard_flask import register_db_dashboard
    register_db_dashboard(app)
    print("✅ Database Dashboard integrated successfully at /dbDashboard-QA")
except Exception as e:
    print(f"Warning: Database Dashboard disabled: {e}")

# Initialize Database Dashboard (registered later after USER_MANAGER set)

# Authentication decorator
def login_required(roles=None):
    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            if not user_manager:
                return f(*args, **kwargs)  # Skip auth if disabled
            
            session_token = flask_session.get('session_token')
            if not session_token:
                # Redirect to login with next for HTML GET requests, else 401 JSON
                next_path = request.path
                accept = request.headers.get('Accept', '')
                if request.method in ['GET', 'HEAD'] and 'text/html' in accept:
                    return redirect(f'/login.html?next={next_path}')
                return jsonify({'error': 'unauthorized'}), 401
            
            user_session = user_manager.validate_session(session_token)
            if not user_session:
                flask_session.pop('session_token', None)
                next_path = request.path
                accept = request.headers.get('Accept', '')
                if request.method in ['GET', 'HEAD'] and 'text/html' in accept:
                    return redirect(f'/login.html?next={next_path}')
                return jsonify({'error': 'unauthorized'}), 401
            
            # Check role permissions
            if roles and user_session['role'] not in roles:
                accept = request.headers.get('Accept', '')
                if request.method in ['GET', 'HEAD'] and 'text/html' in accept:
                    return redirect(f"/login.html?next={request.path}&error=access_denied")
                return jsonify({'error': 'Access denied'}), 403
            
            return f(*args, **kwargs)
        return decorated_function
    return decorator
@app.get("/proxy-pdf")
@login_required(roles=['admin', 'member'])
def proxy_pdf():
    """Fetch a remote PDF and stream it back to the browser to avoid CORS/file-system prompts."""
    url = request.args.get('url', '')
    if not url or not url.lower().startswith(('http://', 'https://')):
        return jsonify({"error": "invalid_url"}), 400

    try:
        r = requests.get(url, timeout=30)
        r.raise_for_status()
        pdf_bytes = io.BytesIO(r.content)
        # Best-effort filename from URL
        filename = url.split('/')[-1] or 'file.pdf'
        resp = send_file(pdf_bytes, mimetype='application/pdf', as_attachment=False, download_name=filename)
        # Ensure browser doesn't save in disk cache
        resp.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
        resp.headers['Pragma'] = 'no-cache'
        resp.headers['Expires'] = '0'
        return resp
    except requests.HTTPError as e:
        return jsonify({"error": "upstream_error", "detail": str(e), "status": getattr(e.response, 'status_code', 0)}), 502
    except Exception as e:
        return jsonify({"error": "proxy_failed", "detail": str(e)}), 500



# ---- Authentication Routes ----
@app.route('/login.html')
def login_page():
    """Serve login page"""
    return send_from_directory('.', 'login.html')

@app.route('/login', methods=['POST'])
def login():
    """Handle login"""
    if not user_manager:
        return jsonify({'error': 'Authentication disabled'}), 500
    
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    
    user = user_manager.authenticate(username, password)
    if user:
        session_token = user_manager.create_session(user['username'], user['role'])
        flask_session['session_token'] = session_token
        
        # Redirect based on role
        # Respect return path if provided
        next_path = request.args.get('next') or request.args.get('redirect')
        if next_path:
            redirect_url = next_path
        else:
            # Choose landing based on role
            if user['role'] == 'admin':
                redirect_url = '/home'
            else:
                redirect_url = '/sessionViewer'
        
        return jsonify({'success': True, 'redirect': redirect_url})
    else:
        return jsonify({'error': 'Invalid credentials'}), 401

@app.route('/logout', methods=['POST'])
def logout():
    """Handle logout"""
    if user_manager and 'session_token' in flask_session:
        user_manager.logout(flask_session['session_token'])
    flask_session.pop('session_token', None)
    return jsonify({'success': True})

# ---- Protected Routes ----
@app.route('/')
@login_required(roles=['admin'])
def index():
    """Admin home page"""
    return send_from_directory('.', 'home.html')

@app.route('/home')
@login_required(roles=['admin'])
def home():
    """Admin home page"""
    return send_from_directory('.', 'home.html')

@app.route('/sessionViewer')
@login_required(roles=['admin', 'member'])
def session_viewer():
    """Session data viewer"""
    return send_from_directory('.', 'index.html')

## Removed legacy /dbDashboard placeholder. Dashboard is exposed only at /dbDashboard-QA

@app.route('/stats')
def stats():
    """Public statistics - Query Runner & Visualizer"""
    return send_from_directory('.', 'stats.html')

@app.route('/stats.js', methods=['GET'])
def serve_stats_js():
    return send_from_directory('.', 'stats.js')

@app.route('/stats.css', methods=['GET'])
def serve_stats_css():
    return send_from_directory('.', 'stats.css')

# ---- Stats API (public, read-only) ----

def _validate_select_query(q: str) -> None:
    if not q or not isinstance(q, str):
        raise ValueError('Invalid query')
    q_upper = q.strip().upper()
    if not q_upper.startswith('SELECT'):
        raise ValueError('Only SELECT queries are allowed')
    dangerous = [
        'INSERT','UPDATE','DELETE','UPSERT','REPLACE','REMOVE','CREATE','DROP','ALTER','TRUNCATE','MERGE','EXECUTE','CALL','EXEC','SYSTEM','SHELL'
    ]
    for kw in dangerous:
        if kw in q_upper:
            raise ValueError(f'Disallowed keyword: {kw}')
    suspicious = [' SET ', ' VALUES ', ' INTO ', ';DELETE', ';UPDATE', ';INSERT', ';DROP', '--', '/*', '*/', 'UNION', 'INFORMATION_SCHEMA']
    for pat in suspicious:
        if pat in q_upper:
            raise ValueError(f'Disallowed pattern: {pat.strip()}')


@app.route('/stats/query', methods=['GET'])
def stats_execute_query():
    q = request.args.get('q')
    try:
        _validate_select_query(q or '')
    except Exception as e:
        return jsonify({'error': str(e)}), 400
    if cbconf is None:
        return jsonify({'error': 'Couchbase config unavailable'}), 500
    if cbconf.couchbase_client is None:
        cbconf.couchbase_client = cbconf.connect_couchbase()
        if cbconf.couchbase_client is None:
            return jsonify({'error': 'Not connected'}), 500
    try:
        rows = []
        for row in cbconf.couchbase_client.cluster.query(q):
            rows.append(row)
        return jsonify({
            'query': q,
            'results': rows,
            'row_count': len(rows),
            'executed_at': datetime.datetime.now().isoformat(),
            'access_mode': 'READ-ONLY',
            'security_validated': True
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ---- Stats query buttons (use shared handler.json) ----
import json as _json

_HANDLERS_PATH = os.path.join(os.path.dirname(__file__), 'handler.json')
_COLOR_PALETTE = ['#6c63ff', '#28a745', '#ffc107', '#dc3545', '#17a2b8', '#fd7e14', '#6f42c1', '#20c997', '#e83e8c', '#6c757d']

def _ensure_handlers_file_stats():
    data = {
        'quick test button': [],
        'query buttons': []
    }
    try:
        if not os.path.exists(_HANDLERS_PATH):
            with open(_HANDLERS_PATH, 'w', encoding='utf-8') as f:
                _json.dump(data, f, indent=2, ensure_ascii=False)
            return data
        with open(_HANDLERS_PATH, 'r', encoding='utf-8') as f:
            loaded = _json.load(f)
            for k in data.keys():
                loaded.setdefault(k, [])
            return loaded
    except Exception:
        with open(_HANDLERS_PATH, 'w', encoding='utf-8') as f:
            _json.dump(data, f, indent=2, ensure_ascii=False)
        return data

def _save_handlers_stats(payload):
    with open(_HANDLERS_PATH, 'w', encoding='utf-8') as f:
        _json.dump(payload, f, indent=2, ensure_ascii=False)

def _assign_unique_color_stats(used_colors: set) -> str:
    for c in _COLOR_PALETTE:
        if c not in used_colors:
            return c
    import random as _random
    while True:
        c = '#%06x' % _random.randint(0, 0xFFFFFF)
        if c not in used_colors:
            return c


@app.route('/stats/handlers', methods=['GET'])
def stats_get_handlers():
    return jsonify(_ensure_handlers_file_stats())

@app.route('/stats/handlers/query', methods=['POST'])
def stats_add_query_button():
    body = request.get_json(silent=True) or {}
    name = body.get('button_name')
    query = body.get('query')
    color = body.get('color')
    if not name or not query:
        return jsonify({'error': 'missing_fields'}), 400
    data = _ensure_handlers_file_stats()
    used = {it.get('color') for it in data['query buttons'] if it.get('color')}
    if not color or color in used:
        color = _assign_unique_color_stats(used)
    import uuid
    item = {'id': uuid.uuid4().hex, 'button name': str(name), 'query': str(query), 'color': color}
    data['query buttons'].append(item)
    _save_handlers_stats(data)
    return jsonify(item)

@app.route('/stats/handlers/query/<item_id>', methods=['PUT'])
def stats_update_query_button(item_id: str):
    body = request.get_json(silent=True) or {}
    new_name = body.get('button_name')
    new_query = body.get('query')
    color = body.get('color')
    data = _ensure_handlers_file_stats()
    updated = None
    for it in data['query buttons']:
        if it.get('id') == item_id:
            if new_name: it['button name'] = str(new_name)
            if new_query is not None: it['query'] = str(new_query)
            if color is not None: it['color'] = color
            updated = it
            break
    if not updated:
        return jsonify({'error': 'not_found'}), 404
    _save_handlers_stats(data)
    return jsonify(updated)

@app.route('/stats/handlers/query/<item_id>', methods=['DELETE'])
def stats_delete_query_button(item_id: str):
    data = _ensure_handlers_file_stats()
    before = len(data['query buttons'])
    data['query buttons'] = [it for it in data['query buttons'] if it.get('id') != item_id]
    _save_handlers_stats(data)
    return jsonify({'deleted': before - len(data['query buttons'])})

# ---- API Routes (Admin/Member access required for sensitive operations) ----
@app.route('/api/user-info')
@login_required()
def get_user_info():
    """Get current user information"""
    session_token = flask_session.get('session_token')
    user_session = user_manager.validate_session(session_token)
    return jsonify({
        'username': user_session['username'],
        'role': user_session['role']
    })

@app.route('/api/add-user', methods=['POST'])
@login_required(roles=['admin'])
def add_user():
    """Add new user (admin only)"""
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    role = data.get('role')
    
    session_token = flask_session.get('session_token')
    success = user_manager.add_user(username, password, role, session_token)
    
    if success:
        return jsonify({'success': True})
    else:
        return jsonify({'error': 'Failed to add user or user already exists'}), 400

@app.route('/api/change-password', methods=['POST'])
@login_required(roles=['admin'])
def admin_change_password():
    """Change user password (admin only)"""
    data = request.get_json()
    username = data.get('username')
    new_password = data.get('newPassword')
    
    session_token = flask_session.get('session_token')
    success = user_manager.change_password(username, '', new_password, session_token)
    
    if success:
        return jsonify({'success': True})
    else:
        return jsonify({'error': 'Failed to change password'}), 400

@app.route('/api/users')
@login_required(roles=['admin'])
def get_users():
    """Get all users (admin only)"""
    session_token = flask_session.get('session_token')
    users = user_manager.get_users(session_token)
    return jsonify(users)

@app.route('/api/network-info')
@login_required(roles=['admin'])
def get_network_info():
    """Get internal IP address and session viewer URL"""
    import socket
    try:
        # Get internal IP address
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        internal_ip = s.getsockname()[0]
        s.close()
        
        # Get current port
        port = int(os.getenv("PORT", 5006))
        
        # Build session viewer URL
        session_viewer_url = f"http://{internal_ip}:{port}/sessionViewer"
        
        return jsonify({
            'internal_ip': internal_ip,
            'port': port,
            'session_viewer_url': session_viewer_url
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/environment')
@login_required(roles=['admin'])
def get_environment():
    """Get current environment (admin only)"""
    current_env = os.getenv('ENVIRONMENT', 'prod')
    return jsonify({'environment': current_env})

@app.route('/api/environment', methods=['POST'])
@login_required(roles=['admin'])
def set_environment():
    """Set environment (admin only)"""
    try:
        data = request.get_json()
        new_env = data.get('environment')
        
        if new_env not in ['prod', 'stage1', 'stage2']:
            return jsonify({'error': 'Invalid environment. Must be prod, stage1, or stage2'}), 400
        
        # Read current secrets.env file
        env_path = os.path.join(os.path.dirname(__file__), 'secrets.env')
        
        if not os.path.exists(env_path):
            return jsonify({'error': 'secrets.env file not found'}), 500
            
        # Read all lines
        with open(env_path, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        
        # Update ENVIRONMENT line
        updated = False
        for i, line in enumerate(lines):
            if line.strip().startswith('ENVIRONMENT='):
                lines[i] = f'ENVIRONMENT={new_env}\n'
                updated = True
                break
        
        # If ENVIRONMENT line doesn't exist, add it at the top
        if not updated:
            lines.insert(0, f'ENVIRONMENT={new_env}\n')
        
        # Write back to file
        with open(env_path, 'w', encoding='utf-8') as f:
            f.writelines(lines)
        
        # Update the current process environment
        os.environ['ENVIRONMENT'] = new_env
        
        return jsonify({'success': True, 'environment': new_env})
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/run-server', methods=['POST'])
@login_required(roles=['admin'])
def run_server():
    """Restart server with specified environment (admin only)"""
    try:
        data = request.get_json()
        env = data.get('environment')
        
        if env not in ['prod', 'stage1', 'stage2']:
            return jsonify({'error': 'Invalid environment. Must be prod, stage1, or stage2'}), 400
        
        # First update the environment
        env_path = os.path.join(os.path.dirname(__file__), 'secrets.env')
        
        if not os.path.exists(env_path):
            return jsonify({'error': 'secrets.env file not found'}), 500
            
        # Read all lines
        with open(env_path, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        
        # Update ENVIRONMENT line
        updated = False
        for i, line in enumerate(lines):
            if line.strip().startswith('ENVIRONMENT='):
                lines[i] = f'ENVIRONMENT={env}\n'
                updated = True
                break
        
        # If ENVIRONMENT line doesn't exist, add it at the top
        if not updated:
            lines.insert(0, f'ENVIRONMENT={env}\n')
        
        # Write back to file
        with open(env_path, 'w', encoding='utf-8') as f:
            f.writelines(lines)
        
        # Schedule server restart (this will actually restart the process)
        import threading
        import sys
        import time
        
        def restart_server():
            time.sleep(1)  # Give time for response to be sent
            os.execv(sys.executable, ['python'] + sys.argv)
        
        restart_thread = threading.Thread(target=restart_server)
        restart_thread.daemon = True
        restart_thread.start()
        
        return jsonify({'success': True, 'message': f'Server restarting with environment: {env}'})
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ---- Static Files ----
@app.route('/<path:filename>')
def static_files(filename):
    """Serve static files (CSS, JS, JSON, etc.)"""
    return send_from_directory('.', filename)

@app.get("/health")
def health():
    return {"status": "ok"}


# -------------------------
# Google Sheets integration
# -------------------------

GS_SCOPES = [
    'https://www.googleapis.com/auth/spreadsheets',
    # Drive is optional; we use read-only for metadata when a URL is provided
    'https://www.googleapis.com/auth/drive.readonly'
]


def _get_sa_credentials():
    if service_account is None or build is None:
        raise RuntimeError('Google APIs libraries are not installed. Add google-api-python-client and google-auth to requirements.txt')
    sa_path = os.getenv('GOOGLE_SA_JSON') or os.path.join(os.path.dirname(__file__), 'config', 'google-service-account.json')
    if not os.path.exists(sa_path):
        raise FileNotFoundError('Service account JSON not found. Expected at GOOGLE_SA_JSON or config/google-service-account.json')
    creds = service_account.Credentials.from_service_account_file(sa_path, scopes=GS_SCOPES)
    return creds


def _sheets_service():
    return build('sheets', 'v4', credentials=_get_sa_credentials())


def _extract_spreadsheet_id(url_or_id: str) -> str:
    s = (url_or_id or '').strip()
    if not s:
        return ''
    # If it's already an ID (no slashes), return as-is
    if re.fullmatch(r'[a-zA-Z0-9_-]{20,}', s):
        return s
    # Common URL formats
    m = re.search(r"/spreadsheets/d/([a-zA-Z0-9_-]+)", s)
    if m:
        return m.group(1)
    return s


def _get_spreadsheet(spreadsheet_id: str) -> Dict[str, Any]:
    svc = _sheets_service()
    return svc.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()

def _get_spreadsheet_with_data(spreadsheet_id: str) -> Dict[str, Any]:
    svc = _sheets_service()
    return svc.spreadsheets().get(spreadsheetId=spreadsheet_id, includeGridData=True).execute()


def _get_sheet_snapshot(spreadsheet_id: str, sheet_title: str, row_count: int, col_count: int) -> Dict[str, Any]:
    """
    Strictly capture one sheet snapshot with:
      - properties(sheetId,title,gridProperties)
      - data.rowData.values: userEnteredValue, userEnteredFormat, note, textFormatRuns, hyperlink, dataValidation
      - merges, basicFilter, conditionalFormats
    No fallbacks. The caller provides row/col counts to bound the A1 range.
    """
    svc = _sheets_service()
    end_col = _column_letter(col_count - 1)
    rng = f"{sheet_title}!A1:{end_col}{row_count}"
    fields = (
        "sheets(properties(sheetId,title,gridProperties),"
        "data.rowData.values(userEnteredValue,userEnteredFormat,note,textFormatRuns,hyperlink,dataValidation),"
        "merges,basicFilter,conditionalFormats)"
    )
    snap = svc.spreadsheets().get(
        spreadsheetId=spreadsheet_id,
        includeGridData=True,
        ranges=[rng],
        fields=fields
    ).execute()
    # Find the matching sheet by title
    target = None
    for sh in snap.get('sheets', []) or []:
        if sh.get('properties', {}).get('title') == sheet_title:
            target = sh
            break
    if target is None:
        raise ValueError(f"sheet_not_found_for_snapshot: '{sheet_title}' in {spreadsheet_id}")
    # Ensure gridProperties include provided row/col bounds if missing
    props = target.setdefault('properties', {})
    grid = props.setdefault('gridProperties', {})
    if 'rowCount' not in grid:
        grid['rowCount'] = row_count
    if 'columnCount' not in grid:
        grid['columnCount'] = col_count
    return target


def _list_sheet_titles(spreadsheet_id: str) -> list:
    meta = _get_spreadsheet(spreadsheet_id)
    return [sh['properties']['title'] for sh in meta.get('sheets', [])]


def _get_sheet_id(spreadsheet_id: str, title: str) -> Optional[int]:
    meta = _get_spreadsheet(spreadsheet_id)
    for sh in meta.get('sheets', []):
        props = sh.get('properties', {})
        if props.get('title') == title:
            return props.get('sheetId')
    return None


def _read_values(spreadsheet_id: str, range_a1: str) -> list:
    svc = _sheets_service()
    resp = svc.spreadsheets().values().get(spreadsheetId=spreadsheet_id, range=range_a1, valueRenderOption='UNFORMATTED_VALUE').execute()
    return resp.get('values', [])


def _write_values(spreadsheet_id: str, range_a1: str, values: list, value_input_option: str = 'RAW') -> None:
    svc = _sheets_service()
    body = { 'range': range_a1, 'values': values, 'majorDimension': 'ROWS' }
    svc.spreadsheets().values().update(spreadsheetId=spreadsheet_id, range=range_a1, valueInputOption=value_input_option, body=body).execute()


def _batch_update(spreadsheet_id: str, requests_payload: list) -> None:
    if not requests_payload:
        return
    svc = _sheets_service()
    svc.spreadsheets().batchUpdate(spreadsheetId=spreadsheet_id, body={'requests': requests_payload}).execute()


def _read_header(spreadsheet_id: str, title: str) -> list:
    values = _read_values(spreadsheet_id, f"{title}!1:1")
    return values[0] if values else []


def _read_column_a(spreadsheet_id: str, title: str) -> list:
    values = _read_values(spreadsheet_id, f"{title}!A2:A")
    return [str(r[0]).strip() for r in values if r and str(r[0]).strip()]


def _column_letter(idx0: int) -> str:
    # Supports AA, AB... for safety
    idx = idx0
    letters = ''
    while True:
        idx, rem = divmod(idx, 26)
        letters = chr(ord('A') + rem) + letters
        if idx == 0:
            break
        idx -= 1
    return letters


def _ensure_state() -> Dict[str, Any]:
    state = _load_json_file(gs_state_path, {})
    state.setdefault('last', {})  # { spreadsheetId, sheetTitle }
    state.setdefault('template', {})  # { spreadsheetId, sheetId, sheetTitle }
    return state


def _save_state(state: Dict[str, Any]) -> None:
    _save_json_file(gs_state_path, state)


@app.get('/gsheets/state')
@login_required(roles=['admin', 'member'])
def gs_get_state():
    # Return current state as-is (template now stores only IDs; no snapshot)
    state = _ensure_state()
    return jsonify(state)


@app.post('/gsheets/state')
@login_required(roles=['admin', 'member'])
def gs_set_state():
    body = request.get_json(silent=True) or {}
    last = {
        'spreadsheetId': _extract_spreadsheet_id(body.get('spreadsheetUrl') or body.get('spreadsheetId') or ''),
        'sheetTitle': body.get('sheetTitle')
    }
    state = _ensure_state()
    state['last'] = last
    _save_state(state)
    return jsonify({'saved': True, 'last': last})


@app.get('/gsheets/list-sheets')
@login_required(roles=['admin', 'member'])
def gs_list_sheets():
    url = request.args.get('url', '')
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id:
        return jsonify({'error': 'invalid_url'}), 400
    titles = _list_sheet_titles(spreadsheet_id)
    return jsonify({'spreadsheetId': spreadsheet_id, 'sheets': titles})


@app.get('/gsheets/headers')
@login_required(roles=['admin', 'member'])
def gs_get_headers():
    url = request.args.get('url', '')
    title = request.args.get('sheetTitle', '')
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id or not title:
        return jsonify({'error': 'missing_params'}), 400
    headers = _read_header(spreadsheet_id, title)
    return jsonify({'headers': headers})


@app.get('/gsheets/mappings')
@login_required(roles=['admin', 'member'])
def gs_get_mappings():
    url = request.args.get('url', '')
    title = request.args.get('sheetTitle', '')
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id or not title:
        return jsonify({'error': 'missing_params'}), 400
    data = _ensure_mappings()
    key = f"{spreadsheet_id}|{title}"
    return jsonify(data.get(key) or {})


@app.post('/gsheets/mappings')
@login_required(roles=['admin', 'member'])
def gs_set_mappings():
    body = request.get_json(silent=True) or {}
    url = body.get('url', '')
    title = body.get('sheetTitle', '')
    mapping = body.get('mapping') or {}
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id or not title:
        return jsonify({'error': 'missing_params'}), 400
    data = _ensure_mappings()
    key = f"{spreadsheet_id}|{title}"
    data[key] = {
        'status': mapping.get('status'),
        'remarks': mapping.get('remarks'),
        'feedback': mapping.get('feedback')
    }
    _save_json_file(gs_mappings_path, data)
    return jsonify({'saved': True})


@app.post('/gsheets/set-template')
@login_required(roles=['admin', 'member'])
def gs_set_template():
    body = request.get_json(silent=True) or {}
    url = body.get('url', '')
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id:
        return jsonify({'error': 'invalid_url'}), 400
    # Expect two template tabs: normal_template and redo_template
    meta = _get_spreadsheet(spreadsheet_id)
    sheets = meta.get('sheets', [])
    if not sheets:
        return jsonify({'error': 'no_sheets_found'}), 400
    name_to_sheet = { sh['properties'].get('title'): sh for sh in sheets }
    normal = name_to_sheet.get('normal_template')
    redo = name_to_sheet.get('redo_template')
    missing = []
    if normal is None: missing.append('normal_template')
    if redo is None: missing.append('redo_template')
    if missing:
        return jsonify({'error': 'template_tabs_missing', 'missing': missing, 'message': 'Template spreadsheet must contain tabs named normal_template and redo_template'}), 400
    # Persist IDs only; no snapshot JSON
    state = _ensure_state()
    state['template'] = {
        'spreadsheetId': spreadsheet_id,
        'sheets': {
            'normal': {
                'sheetId': normal['properties']['sheetId'],
                'sheetTitle': normal['properties']['title']
            },
            'redo': {
                'sheetId': redo['properties']['sheetId'],
                'sheetTitle': redo['properties']['title']
            }
        }
    }
    _save_state(state)
    return jsonify({'saved': True, 'template': state['template']})


@app.post('/gsheets/create-subsheet')
@login_required(roles=['admin', 'member'])
def gs_create_subsheet():
    body = request.get_json(silent=True) or {}
    dest_url = body.get('url', '')
    title = (body.get('title') or '').strip()
    template_type = (body.get('templateType') or 'normal').strip().lower()
    if not title:
        return jsonify({'error': 'missing_title'}), 400
    dest_spreadsheet_id = _extract_spreadsheet_id(dest_url)
    if not dest_spreadsheet_id:
        return jsonify({'error': 'invalid_url'}), 400
    # Require template IDs from state
    state = _ensure_state()
    tpl = state.get('template') or {}
    src_ss_id = tpl.get('spreadsheetId')
    sheets_map = (tpl.get('sheets') or {})
    if template_type not in ('normal', 'redo'):
        template_type = 'normal'
    sel = sheets_map.get(template_type) or {}
    src_sheet_id = sel.get('sheetId')
    if not src_ss_id or src_sheet_id is None:
        return jsonify({'error': 'template_not_set', 'message': 'Set a template using /gsheets/set-template first.'}), 400
    svc = _sheets_service()
    # Copy template sheet into destination spreadsheet
    copy_resp = svc.spreadsheets().sheets().copyTo(
        spreadsheetId=src_ss_id,
        sheetId=src_sheet_id,
        body={ 'destinationSpreadsheetId': dest_spreadsheet_id }
    ).execute()
    new_sheet_id = copy_resp.get('sheetId') or copy_resp.get('properties', {}).get('sheetId')
    if not new_sheet_id:
        return jsonify({'error': 'copy_failed'}), 500
    # Rename copied sheet to requested title; then read back actual title
    actual_title = None
    try:
        svc.spreadsheets().batchUpdate(
            spreadsheetId=dest_spreadsheet_id,
            body={ 'requests': [{ 'updateSheetProperties': { 'properties': { 'sheetId': new_sheet_id, 'title': title }, 'fields': 'title' } }] }
        ).execute()
    except Exception:
        pass
    try:
        meta2 = _get_spreadsheet(dest_spreadsheet_id)
        for sh in meta2.get('sheets', []) or []:
            props = sh.get('properties', {})
            if props.get('sheetId') == new_sheet_id:
                actual_title = props.get('title')
                break
    except Exception:
        actual_title = None
    return jsonify({'created': True, 'sheetTitle': actual_title or title, 'method': 'copyTo', 'templateType': template_type})


@app.post('/gsheets/create-subsheet-from-snapshot')
@login_required(roles=['admin', 'member'])
def gs_create_subsheet_from_snapshot():
    # Backward-compatible route: now uses copyTo like /gsheets/create-subsheet
    body = request.get_json(silent=True) or {}
    dest_url = body.get('url', '')
    title = (body.get('title') or '').strip()
    template_type = (body.get('templateType') or 'normal').strip().lower()
    if not title:
        return jsonify({'error': 'missing_title'}), 400
    dest_spreadsheet_id = _extract_spreadsheet_id(dest_url)
    if not dest_spreadsheet_id:
        return jsonify({'error': 'invalid_url'}), 400
    state = _ensure_state()
    tpl = state.get('template') or {}
    src_ss_id = tpl.get('spreadsheetId')
    sheets_map = (tpl.get('sheets') or {})
    if template_type not in ('normal', 'redo'):
        template_type = 'normal'
    sel = sheets_map.get(template_type) or {}
    src_sheet_id = sel.get('sheetId')
    if not src_ss_id or src_sheet_id is None:
        return jsonify({'error': 'template_not_set', 'message': 'Set a template using /gsheets/set-template first.'}), 400
    svc = _sheets_service()
    copy_resp = svc.spreadsheets().sheets().copyTo(
        spreadsheetId=src_ss_id,
        sheetId=src_sheet_id,
        body={ 'destinationSpreadsheetId': dest_spreadsheet_id }
    ).execute()
    new_sheet_id = copy_resp.get('sheetId') or copy_resp.get('properties', {}).get('sheetId')
    if not new_sheet_id:
        return jsonify({'error': 'copy_failed'}), 500
    actual_title = None
    try:
        svc.spreadsheets().batchUpdate(
            spreadsheetId=dest_spreadsheet_id,
            body={ 'requests': [{ 'updateSheetProperties': { 'properties': { 'sheetId': new_sheet_id, 'title': title }, 'fields': 'title' } }] }
        ).execute()
    except Exception:
        pass
    try:
        meta2 = _get_spreadsheet(dest_spreadsheet_id)
        for sh in meta2.get('sheets', []) or []:
            props = sh.get('properties', {})
            if props.get('sheetId') == new_sheet_id:
                actual_title = props.get('title')
                break
    except Exception:
        actual_title = None
    return jsonify({'created': True, 'sheetTitle': actual_title or title, 'method': 'copyTo', 'templateType': template_type})


def _build_session_files_from_sheet(spreadsheet_id: str, title: str, include_headers: list[str], comment_header: Optional[str] = None) -> Dict[str, Any]:
    headers = _read_header(spreadsheet_id, title)
    header_index = {h: i for i, h in enumerate(headers)}
    sessions = _read_column_a(spreadsheet_id, title)

    # Write session_ids.txt
    with open(session_txt_path, 'w', encoding='utf-8') as f:
        f.write("\n".join(sessions))

    result = {
        'sessionsCount': len(sessions),
        'headers': headers
    }

    include_headers = [h for h in (include_headers or []) if h in header_index and h not in ('Session ID', 'session id', 'Session', 'session')]
    # Resolve a single comment header if provided
    comment_header_norm = None
    if comment_header:
        if comment_header in header_index:
            comment_header_norm = comment_header
        else:
            _lc_map = {str(h).strip().lower(): h for h in headers}
            comment_header_norm = _lc_map.get(str(comment_header).strip().lower())
    # Build a superset of columns we must read: selected redo headers + optional comment header
    read_headers = list(include_headers)
    if comment_header_norm and comment_header_norm not in read_headers:
        read_headers.append(comment_header_norm)

    if read_headers:
        # Read full value grid for selected headers
        max_col = max(header_index[h] for h in read_headers) + 1
        # A2:Z or similar, compute letter range
        col_letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
        end_col = col_letters[max_col - 1] if max_col <= len(col_letters) else 'Z'
        values = _read_values(spreadsheet_id, f"{title}!A2:{end_col}")
        out = []
        # Detect if a header explicitly named 'Redo Ids' (case-insensitive) is included
        _lc_map = {str(h).strip().lower(): h for h in headers}
        _redo_ids_header = None
        for _h in include_headers:
            if str(_h).strip().lower() == 'redo ids':
                _redo_ids_header = _h
                break
        for r in values:
            sid = str(r[0]).strip() if len(r) > 0 else ''
            if not sid:
                continue
            comment_val = ''
            # Build redos
            redo_parts = []
            if _redo_ids_header:
                # Parse the 'Redo Ids' cell into a clean list of session IDs
                idx = header_index[_redo_ids_header]
                cell = str(r[idx]).strip() if idx < len(r) and r[idx] is not None else ''
                if cell:
                    _tmp = cell.replace('\r', '\n').replace('\n', ',')
                    _parts = [p.strip() for p in _tmp.split(',') if p and p.strip()]
                    for p in _parts:
                        # Keep tokens that look like session IDs (contain a hyphen)
                        if '-' in p:
                            redo_parts.append(p)
            else:
                # Collect descriptive content from selected headers
                for h in include_headers:
                    idx = header_index[h]
                    cell = str(r[idx]).strip() if idx < len(r) and r[idx] is not None else ''
                    if not cell:
                        continue
                    redo_parts.append(f"{h}: {cell}")
                # Ensure the actual session id is present for matching logic
                if sid and sid not in redo_parts:
                    redo_parts.append(sid)
            # Pull comment value from explicit comment header if available
            if comment_header_norm and comment_header_norm in header_index:
                _idx = header_index[comment_header_norm]
                if _idx < len(r) and r[_idx] is not None:
                    comment_val = str(r[_idx]).strip()
            if not comment_val:
                # Fallback: try columns literally named Comment/Comments
                for _h2 in headers:
                    if str(_h2).strip().lower() in ('comment', 'comments'):
                        _idx2 = header_index[_h2]
                        if _idx2 < len(r) and r[_idx2] is not None:
                            comment_val = str(r[_idx2]).strip()
                        break
            # When not using explicit 'Redo Ids', include the HI comment inline for visibility
            final_redoid = list(redo_parts)
            if not _redo_ids_header and comment_val:
                final_redoid = [f"other contentfrom HI: {comment_val}"] + final_redoid
            out.append({ 'comment': comment_val, 'redoid': final_redoid })
        # Save session_ids.json
        with open(session_json_path, 'w', encoding='utf-8') as jf:
            json.dump(out, jf, ensure_ascii=False, indent=2)
        result['jsonSaved'] = True
        result['jsonCount'] = len(out)

    return result


@app.post('/gsheets/load-sessions')
@login_required(roles=['admin', 'member'])
def gs_load_sessions():
    body = request.get_json(silent=True) or {}
    url = body.get('url', '')
    title = body.get('sheetTitle')
    include_headers = body.get('includeHeaders') or []
    comment_header = body.get('commentHeader')
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id or not title:
        return jsonify({'error': 'missing_params'}), 400
    if title not in _list_sheet_titles(spreadsheet_id):
        return jsonify({'error': 'sheet_not_found'}), 404
    res = _build_session_files_from_sheet(spreadsheet_id, title, include_headers, comment_header)
    # persist last state
    state = _ensure_state()
    state['last'] = {'spreadsheetId': spreadsheet_id, 'sheetTitle': title}
    _save_state(state)
    return jsonify({'saved': True, 'includedHeaders': include_headers, 'commentHeader': comment_header, **res})


@app.post('/gsheets/populate-from-redo')
@login_required(roles=['admin', 'member'])
def gs_populate_from_redo():
    body = request.get_json(silent=True) or {}
    url = body.get('url', '')
    title = body.get('sheetTitle')
    redo_json = body.get('redoJson') or []
    redo_id_header = (body.get('redoIdHeader') or 'Redo Ids').strip()
    comment_header = (body.get('commentHeader') or 'Comment from HI dashboard').strip()
    create_if_missing = bool(body.get('createIfMissing', True))
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id or not title:
        return jsonify({'error': 'missing_params'}), 400
    # Ensure headers exist / create missing as requested
    headers = _read_header(spreadsheet_id, title)
    if not headers:
        # At least ensure Session ID exists in A1
        _write_values(spreadsheet_id, f"{title}!A1", [["Session ID"]])
        headers = ['Session ID']
    # Determine or create redo/comment columns
    header_index = {h: i for i, h in enumerate(headers)}
    requests_payload = []
    svc = _sheets_service()
    sheet_id = _get_sheet_id(spreadsheet_id, title)
    def _ensure_column(header_name: str) -> int:
        if header_name in header_index:
            return header_index[header_name]
        if not create_if_missing:
            # Default to appending into the last column if not creating
            return len(headers) - 1 if headers else 0
        # Create a new column at the end
        new_idx = len(headers)
        # Write header cell value
        requests_payload.append({
            'updateCells': {
                'start': { 'sheetId': sheet_id, 'rowIndex': 0, 'columnIndex': new_idx },
                'rows': [{ 'values': [{ 'userEnteredValue': { 'stringValue': header_name } }] }],
                'fields': 'userEnteredValue'
            }
        })
        # Best-effort: copy header cell formatting from previous column if exists
        if new_idx > 0:
            requests_payload.append({
                'copyPaste': {
                    'source': {
                        'sheetId': sheet_id,
                        'startRowIndex': 0, 'endRowIndex': 1,
                        'startColumnIndex': new_idx - 1, 'endColumnIndex': new_idx
                    },
                    'destination': {
                        'sheetId': sheet_id,
                        'startRowIndex': 0, 'endRowIndex': 1,
                        'startColumnIndex': new_idx, 'endColumnIndex': new_idx + 1
                    },
                    'pasteType': 'PASTE_FORMAT'
                }
            })
        headers.append(header_name)
        header_index[header_name] = new_idx
        return new_idx
    # Resolve/ensure target columns
    redo_idx = _ensure_column(redo_id_header)
    comment_idx = _ensure_column(comment_header)
    # If we queued header creation/formatting, apply first
    if requests_payload:
        svc.spreadsheets().batchUpdate(spreadsheetId=spreadsheet_id, body={ 'requests': requests_payload }).execute()
        requests_payload.clear()
    # Build rows
    rows = []
    normalized_ids = []
    for item in redo_json:
        arr = item.get('redoid') or []
        ids = [str(x).strip() for x in arr if str(x).strip()]
        if not ids:
            continue
        sid_cell = ids[0] if len(ids) < 2 else f"{ids[0]}\n{ids[-1]}"
        redo_cell = ", ".join(ids)
        comment_cell = str(item.get('comment') or '')
        # Expand row to max needed columns
        max_len = max(redo_idx, comment_idx, 1) + 1
        row = [''] * max_len
        row[0] = sid_cell
        row[redo_idx] = redo_cell
        row[comment_idx] = comment_cell
        rows.append(row)
        if len(ids) < 3:
            normalized_ids.extend(ids)
        else:
            normalized_ids.extend([ids[0], ids[-1]])
    if rows:
        _write_values(spreadsheet_id, f"{title}!A2", rows)
    # Save local files as well
    with open(session_json_path, 'w', encoding='utf-8') as jf:
        json.dump(redo_json, jf, ensure_ascii=False, indent=2)
    if normalized_ids:
        unique_ids = list(dict.fromkeys(normalized_ids))
        with open(session_txt_path, 'w', encoding='utf-8') as wf:
            wf.write("\n".join(unique_ids))
    return jsonify({'updated': True, 'rowsWritten': len(rows), 'redoIdHeader': redo_id_header, 'commentHeader': comment_header})


@app.post('/gsheets/update-cells')
@login_required(roles=['admin', 'member'])
def gs_update_cells():
    body = request.get_json(silent=True) or {}
    url = body.get('url', '')
    title = body.get('sheetTitle')
    session_id = body.get('sessionId')
    updates = body.get('updates') or {}
    spreadsheet_id = _extract_spreadsheet_id(url)
    if not spreadsheet_id or not title or not session_id or not updates:
        return jsonify({'error': 'missing_params'}), 400
    headers = _read_header(spreadsheet_id, title)
    header_index = {h: i for i, h in enumerate(headers)}
    header_index_lc = {str(h).strip().lower(): i for h, i in header_index.items()}
    # Find all matching rows by column A
    col_a = _read_column_a(spreadsheet_id, title)
    # Compute row numbers (1-based). We started A2, so add 2 offset
    # Support cells that contain multiple session IDs (newline/comma/space separated)
    match_rows = []
    for i, v in enumerate(col_a):
        s = str(v).strip()
        if not s:
            continue
        if s == session_id:
            match_rows.append(i + 2)
            continue
        parts = [p.strip() for p in re.split(r"[\s,;|/]+", s) if p and p.strip()]
        if session_id in parts:
            match_rows.append(i + 2)
    if not match_rows:
        return jsonify({'updated': 0, 'reason': 'no_matching_rows'}), 200
    # Load mapping for this sheet (optional)
    mappings = _ensure_mappings()
    map_key = f"{spreadsheet_id}|{title}"
    mapping = mappings.get(map_key) or {}

    # Prepare value updates for each header present
    value_updates = []
    for raw_key, val in updates.items():
        key = raw_key
        col_idx = None
        # direct match
        if key in header_index:
            col_idx = header_index[key]
        else:
            # case-insensitive header match
            k_lc = str(key).strip().lower()
            if k_lc in header_index_lc:
                col_idx = header_index_lc[k_lc]
            else:
                # try canonical mapping
                canon = k_lc
                if canon in ('developer status', 'status') and mapping.get('status'):
                    mapped = mapping.get('status')
                    col_idx = header_index.get(mapped) or header_index_lc.get(str(mapped).strip().lower())
                elif canon in ('dev remarks', 'dev remarks (issue in field)', 'remarks') and mapping.get('remarks'):
                    mapped = mapping.get('remarks')
                    col_idx = header_index.get(mapped) or header_index_lc.get(str(mapped).strip().lower())
                elif canon in ('feedback', 'feedback required') and mapping.get('feedback'):
                    mapped = mapping.get('feedback')
                    col_idx = header_index.get(mapped) or header_index_lc.get(str(mapped).strip().lower())
                # heuristic fallback if still None
                if col_idx is None:
                    def find_by_keywords(keywords: list[str]) -> Optional[int]:
                        for h, idx in header_index_lc.items():
                            if all(kw in h for kw in keywords):
                                return idx
                        return None
                    if canon in ('developer status', 'status'):
                        col_idx = find_by_keywords(['status']) or find_by_keywords(['developer','status'])
                    elif canon in ('dev remarks', 'dev remarks (issue in field)', 'remarks'):
                        col_idx = find_by_keywords(['remarks']) or find_by_keywords(['dev','remarks'])
                    elif canon in ('feedback', 'feedback required'):
                        col_idx = find_by_keywords(['feedback'])
        if col_idx is None:
            continue
        col_letter = _column_letter(col_idx)
        for r in match_rows:
            value_updates.append({
                'range': f"{title}!{col_letter}{r}",
                'values': [[str(val)]]
            })
    if not value_updates:
        return jsonify({'updated': 0, 'reason': 'no_known_headers'}), 200
    # Batch update values
    svc = _sheets_service()
    svc.spreadsheets().values().batchUpdate(
        spreadsheetId=spreadsheet_id,
        body={
            'valueInputOption': 'USER_ENTERED',
            'data': value_updates
        }
    ).execute()
    return jsonify({'updated': len(value_updates), 'rowsAffected': len(match_rows)})


@app.post("/agent-extraction")
@login_required(roles=['admin', 'member'])
def http_agent_extraction():
    payload = request.get_json(force=True, silent=True) or {}
    docid = payload.get("docid") or payload.get("sessionid")
    template = payload.get("template")
    checkfors3 = bool(payload.get("checkfors3", False))
    get_reason = bool(payload.get("get_reason", False))
    token = request.headers.get("X-Auth-Token") or payload.get("token")

    if not docid:
        return jsonify({"error": "missing_docid"}), 400

    try:
        out = run_agent_extraction(docid, template, checkfors3, get_reason, DiroAuth(token))
        return jsonify(out)
    except requests.HTTPError as e:
        return jsonify({"error": "upstream_error", "detail": str(e), "body": getattr(e.response, 'text', '')}), 502


@app.post("/automated-qa")
@login_required(roles=['admin', 'member'])
def http_automated_qa():
    payload = request.get_json(force=True, silent=True) or {}
    sessionid = payload.get("sessionid")
    extracted = payload.get("extractedfields") or {}
    token = request.headers.get("X-Auth-Token") or payload.get("token")

    if not sessionid:
        return jsonify({"error": "missing_sessionid"}), 400

    try:
        out = run_automated_qa(sessionid, extracted, DiroAuth(token))
        return jsonify(out)
    except requests.HTTPError as e:
        return jsonify({"error": "upstream_error", "detail": str(e), "body": getattr(e.response, 'text', '')}), 502


def _find_pdf(sessionid: str) -> Optional[str]:
    candidates = [
        os.path.join(PDF_UTILITY_DIR, f"{sessionid}.pdf"),
        os.path.join(os.path.expanduser("~/Downloads/utility"), f"{sessionid}.pdf"),
        os.path.join(os.path.expanduser("~/Downloads"), f"{sessionid}.pdf"),
    ]
    for p in candidates:
        if os.path.isfile(p):
            return p
    return None


@app.post("/paddle-ocr")
@login_required(roles=['admin', 'member'])
def http_paddle_ocr():
    payload = request.get_json(force=True, silent=True) or {}
    sessionid = payload.get("sessionid")
    if not sessionid:
        return jsonify({"error": "missing_sessionid"}), 400

    pdf_path = _find_pdf(sessionid)
    if not pdf_path:
        return jsonify({"error": "file_not_found", "expected": f"{sessionid}.pdf"}), 404

    try:
        content = run_paddle_ocr(sessionid, pdf_path)
        return send_file(
            io.BytesIO(content),
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"{sessionid}-paddle-ocr.pdf",
        )
    except requests.HTTPError as e:
        return jsonify({"error": "upstream_error", "detail": str(e), "body": getattr(e.response, 'text', '')}), 502


@app.post("/paddle-ocr-upload")
def http_paddle_ocr_upload():
    sessionid = request.form.get("sessionid")
    file = request.files.get("file")
    if not sessionid or not file:
        return jsonify({"error": "missing_params"}), 400

    # Forward the uploaded file directly to DIRO
    try:
        files = {
            "sessionid": (None, sessionid),
            "file": (file.filename or f"{sessionid}.pdf", file.stream, "application/pdf"),
        }
        resp = requests.post(PADDLE_OCR_URL, files=files, timeout=240)
        resp.raise_for_status()
        return send_file(
            io.BytesIO(resp.content),
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"{sessionid}-paddle-ocr.pdf",
        )
    except requests.HTTPError as e:
        return jsonify({"error": "upstream_error", "detail": str(e), "body": getattr(e.response, 'text', '')}), 502


@app.post("/save-session-ids")
@login_required(roles=['admin', 'member'])
def save_session_ids():
    """Save session IDs to file"""
    try:
        data = request.get_json()
        mode = data.get('mode')
        session_ids_text = data.get('sessionIds', '')
        redo_json = data.get('redoJson') or []

        # Always write the txt content (may be empty if json mode)
        with open(session_txt_path, 'w', encoding='utf-8') as f:
            f.write(session_ids_text or '')

        # If JSON mode, persist JSON and also normalize session_ids.txt
        if mode == 'json':
            # Save raw JSON for extractor to read comments/redo ids
            with open(session_json_path, 'w', encoding='utf-8') as jf:
                json.dump(redo_json, jf, ensure_ascii=False, indent=2)

            # Build session id list from redo rules
            # For each item, if redoid present:
            #  - <3 sessions: include all
            #  - >=3 sessions: include first and last only
            normalized_ids = []
            for item in redo_json:
                arr = item.get('redoid') or []
                if not isinstance(arr, list):
                    continue
                ids = [str(x).strip() for x in arr if str(x).strip()]
                if len(ids) == 0:
                    continue
                if len(ids) < 3:
                    normalized_ids.extend(ids)
                else:
                    normalized_ids.extend([ids[0], ids[-1]])

            # Overwrite txt with ONLY the new unique IDs (drop previous ones)
            if normalized_ids:
                # preserve order while de-duplicating
                unique_ids = list(dict.fromkeys(normalized_ids))
                with open(session_txt_path, 'w', encoding='utf-8') as wf:
                    wf.write("\n".join(unique_ids))
        else:
            # TXT mode: remove any stale JSON so runserver does not try to parse it
            try:
                if os.path.exists(session_json_path):
                    os.remove(session_json_path)
            except Exception:
                pass
        
        return jsonify({"status": "success"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

from session_data_extractor import SessionDataExtractor

@app.get("/runserver")
@login_required(roles=['admin', 'member'])
def extract_session_data():
    """Main function to run the script"""
   
    session_ids = []
    
    # Try to load session IDs from file first
    try:
        with open(session_txt_path, 'r') as f:
            session_ids = [line.strip() for line in f if line.strip()]
        print(f"Loaded {len(session_ids)} session IDs from session_txt_path")
    except FileNotFoundError:
        print("session_txt_path not found")
        return jsonify({"error": "session_txt_path not found"}), 404
    
    if not session_ids:
        print("Error: No session IDs provided!")
        return jsonify({"error": "No session IDs in file"}), 400
    
    print(f"Processing {len(session_ids)} session IDs...")
    # Enable JSON-aware mode ONLY if session_ids.json exists AND is valid non-empty JSON array
    run_from_json = False
    if os.path.exists(session_json_path):
        try:
            with open(session_json_path, 'r', encoding='utf-8') as jf:
                data = json.load(jf)
                if isinstance(data, list) and len(data) > 0:
                    run_from_json = True
                else:
                    print("session_ids.json present but empty or not a list; using TXT mode")
        except Exception as e:
            print(f"Invalid session_ids.json; ignoring JSON mode: {e}")
            run_from_json = False
    extractor = SessionDataExtractor(run_from_json=run_from_json)
    extractor.process_sessions(session_ids, delay=0.5)  # 1 second delay between requests
    return jsonify({"message": f"Processing {len(session_ids)} session IDs completed"})



if __name__ == "__main__":

    
    port = int(os.getenv("PORT", 5006))
    print(f"server started on http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=False)

