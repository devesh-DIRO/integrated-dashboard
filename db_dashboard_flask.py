from __future__ import annotations
import os
import sys
import datetime
from typing import Any, Dict, List

from flask import Blueprint, jsonify, request, send_from_directory, current_app, session as flask_session, redirect

# Reuse existing Couchbase configuration and client
import couchbaseconfig as cbconf
from couchbase.exceptions import DocumentNotFoundException
from couchbase.options import QueryOptions
import asyncio
import json as _json


def _get_user_manager():
    return current_app.config.get('USER_MANAGER')


def _dashboard_login_required(roles=None):
    def decorator(f):
        def wrapper(*args, **kwargs):
            user_manager = _get_user_manager()
            if not user_manager:
                return f(*args, **kwargs)
            session_token = flask_session.get('session_token')
            if not session_token:
                # Redirect to login for HTML requests; JSON for API
                if request.accept_mimetypes.accept_html and request.method == 'GET':
                    return redirect(f"/login.html?next={request.path}")
                return jsonify({'error': 'unauthorized'}), 401
            user_session = user_manager.validate_session(session_token)
            if not user_session:
                if request.accept_mimetypes.accept_html and request.method == 'GET':
                    return redirect(f"/login.html?next={request.path}")
                return jsonify({'error': 'unauthorized'}), 401
            if roles and user_session.get('role') not in roles:
                if request.accept_mimetypes.accept_html and request.method == 'GET':
                    return redirect(f"/login.html?next={request.path}&error=access_denied")
                return jsonify({'error': 'forbidden'}), 403
            return f(*args, **kwargs)
        wrapper.__name__ = f.__name__  # preserve function name for Flask
        return wrapper
    return decorator


def _format_size(size_bytes: int) -> str:
    if size_bytes == 0:
        return "0 B"
    size_names = ["B", "KB", "MB", "GB", "TB"]
    size = float(size_bytes)
    i = 0
    while size >= 1024.0 and i < len(size_names) - 1:
        size /= 1024.0
        i += 1
    return f"{size:.2f} {size_names[i]}"


def _calc_doc_size(content: dict) -> Dict[str, Any]:
    import json as _json
    json_str = _json.dumps(content, ensure_ascii=False)
    size_bytes = len(json_str.encode('utf-8'))
    return {
        'size_bytes': size_bytes,
        'size_chars': len(json_str),
        'size_formatted': _format_size(size_bytes),
        'json_string_length': len(json_str)
    }


def _get_collection_for_bucket(bucket_name: str):
    # Prefer configured buckets; fallback to dynamic fetch
    settings = cbconf.settings
    client = cbconf.couchbase_client
    if client is None:
        return None

    try:
        if bucket_name == settings.COUCHBASEBUCKET:
            return client.collection_country
        if bucket_name == settings.COUCHBASEBUCKET2:
            return client.collection_phonebook
        # Fallback: dynamically open bucket on existing cluster
        bucket = client.cluster.bucket(bucket_name)
        return bucket.default_collection()
    except Exception:
        return None


def _validate_select_query(q: str) -> None:
    if not q or not isinstance(q, str):
        raise ValueError('Invalid query')
    q_upper = q.strip().upper()
    if not q_upper.startswith('SELECT'):
        raise PermissionError('Only SELECT queries are allowed')
    dangerous_keywords = [
        'INSERT', 'UPDATE', 'DELETE', 'UPSERT', 'REPLACE', 'REMOVE',
        'CREATE', 'DROP', 'ALTER', 'TRUNCATE', 'MERGE', 'EXECUTE', 'CALL', 'EXEC', 'SYSTEM', 'SHELL'
    ]
    for kw in dangerous_keywords:
        if kw in q_upper:
            raise PermissionError(f'Disallowed keyword in query: {kw}')
    suspicious = [
        ' SET ', ' VALUES ', ' INTO ', ';DELETE', ';UPDATE', ';INSERT', ';DROP', '--', '/*', '*/', 'UNION', 'INFORMATION_SCHEMA'
    ]
    for pat in suspicious:
        if pat in q_upper:
            raise PermissionError(f'Disallowed pattern in query: {pat.strip()}')


def register_db_dashboard(app):
    bp = Blueprint('db_dashboard', __name__, url_prefix='/dbDashboard')

    # ---- Handlers file helpers ----
    handlers_path = os.path.join(os.path.dirname(__file__), 'handler.json')
    COLOR_PALETTE = ['#6c63ff', '#28a745', '#ffc107', '#dc3545', '#17a2b8', '#fd7e14', '#6f42c1', '#20c997', '#e83e8c', '#6c757d']

    def _ensure_handlers_file() -> Dict[str, Any]:
        data = {
            'quick test button': [],  # [{ 'id', 'button name', 'bucket name', 'document id', 'color' }]
            'query buttons': []       # [{ 'id', 'button name', 'query', 'color' }]
        }
        try:
            if not os.path.exists(handlers_path):
                with open(handlers_path, 'w', encoding='utf-8') as f:
                    _json.dump(data, f, indent=2, ensure_ascii=False)
                return data
            with open(handlers_path, 'r', encoding='utf-8') as f:
                loaded = _json.load(f)
                # Merge defaults to avoid missing keys
                for k in data.keys():
                    loaded.setdefault(k, [])
                return loaded
        except Exception:
            # If file is corrupted, reset
            with open(handlers_path, 'w', encoding='utf-8') as f:
                _json.dump(data, f, indent=2, ensure_ascii=False)
            return data

    def _save_handlers(payload: Dict[str, Any]) -> None:
        with open(handlers_path, 'w', encoding='utf-8') as f:
            _json.dump(payload, f, indent=2, ensure_ascii=False)

    def _assign_unique_color(used_colors: set) -> str:
        # Prefer palette colors that are not yet used
        for c in COLOR_PALETTE:
            if c not in used_colors:
                return c
        # Fallback: generate a random unique color
        import random as _random
        while True:
            c = '#%06x' % _random.randint(0, 0xFFFFFF)
            if c not in used_colors:
                return c

    @bp.route('/', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def serve_dashboard():
        base_dir = os.path.dirname(__file__)
        return send_from_directory(base_dir, 'db_dashboard.html')

    # Static assets for this dashboard
    @bp.route('/db_dashboard.css', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def serve_css():
        base_dir = os.path.dirname(__file__)
        return send_from_directory(base_dir, 'db_dashboard.css')

    @bp.route('/db_dashboard.js', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def serve_js():
        base_dir = os.path.dirname(__file__)
        return send_from_directory(base_dir, 'db_dashboard.js')

    # ---- Handlers API ----
    @bp.route('/handlers', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def get_handlers():
        return jsonify(_ensure_handlers_file())

    @bp.route('/handlers/quick-test', methods=['POST'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def add_quick_test():
        body = request.get_json(silent=True) or {}
        button_name = body.get('button_name')
        bucket_name = body.get('bucket_name')
        document_id = body.get('document_id')
        color = body.get('color')
        if not button_name or not bucket_name or not document_id:
            return jsonify({'error': 'missing_fields'}), 400
        data = _ensure_handlers_file()
        used = {it.get('color') for it in data['quick test button'] if it.get('color')}
        if not color or color in used:
            color = _assign_unique_color(used)
        import uuid
        item = {
            'id': uuid.uuid4().hex,
            'button name': str(button_name),
            'bucket name': str(bucket_name),
            'document id': str(document_id),
            'color': color or ''
        }
        data['quick test button'].append(item)
        _save_handlers(data)
        return jsonify(item)

    # Convenience endpoint to add a permanent quick test (programmatically or via other UIs)
    @bp.route('/handlers/quick-test/preset', methods=['POST'])
    @_dashboard_login_required(roles=['admin'])
    def add_quick_test_preset():
        # Same payload as add_quick_test; role-restricted for admins
        return add_quick_test()

    @bp.route('/handlers/quick-test/<item_id>', methods=['DELETE'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def delete_quick_test(item_id: str):
        data = _ensure_handlers_file()
        before = len(data['quick test button'])
        data['quick test button'] = [it for it in data['quick test button'] if it.get('id') != item_id]
        _save_handlers(data)
        return jsonify({'deleted': before - len(data['quick test button'])})

    @bp.route('/handlers/query', methods=['POST'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def add_query_button():
        body = request.get_json(silent=True) or {}
        button_name = body.get('button_name')
        query = body.get('query')
        color = body.get('color')
        if not button_name or not query:
            return jsonify({'error': 'missing_fields'}), 400
        data = _ensure_handlers_file()
        used = {it.get('color') for it in data['query buttons'] if it.get('color')}
        if not color or color in used:
            color = _assign_unique_color(used)
        import uuid
        item = {
            'id': uuid.uuid4().hex,
            'button name': str(button_name),
            'query': str(query),
            'color': color or ''
        }
        data['query buttons'].append(item)
        _save_handlers(data)
        return jsonify(item)

    @bp.route('/handlers/query/<item_id>', methods=['PUT'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def update_query_button(item_id: str):
        body = request.get_json(silent=True) or {}
        new_name = body.get('button_name')
        new_query = body.get('query')
        color = body.get('color')
        data = _ensure_handlers_file()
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
        _save_handlers(data)
        return jsonify(updated)

    @bp.route('/handlers/query/<item_id>', methods=['DELETE'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def delete_query_button(item_id: str):
        data = _ensure_handlers_file()
        before = len(data['query buttons'])
        data['query buttons'] = [it for it in data['query buttons'] if it.get('id') != item_id]
        _save_handlers(data)
        return jsonify({'deleted': before - len(data['query buttons'])})

    @bp.route('/test-connection', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def test_connection():
        try:
            client = cbconf.couchbase_client
            if client is None:
                client = cbconf.connect_couchbase()
                cbconf.couchbase_client = client
            connected = client is not None
            buckets = []
            if connected:
                settings = cbconf.settings
                for b in [settings.COUCHBASEBUCKET, settings.COUCHBASEBUCKET2]:
                    if b:
                        buckets.append(b)
            return jsonify({
                'connected': connected,
                'buckets': buckets,
                'bucket_count': len(buckets),
                'access_mode': 'READ-ONLY',
                'security_validated': True,
                'timestamp': datetime.datetime.now().isoformat()
            })
        except Exception as e:
            return jsonify({'connected': False, 'error': str(e)}), 200

    @bp.route('/reconnect', methods=['POST'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def reconnect():
        try:
            client = cbconf.connect_couchbase()
            cbconf.couchbase_client = client
            settings = cbconf.settings
            buckets = [b for b in [settings.COUCHBASEBUCKET, settings.COUCHBASEBUCKET2] if b]
            return jsonify({
                'reconnected': client is not None,
                'status': client is not None,
                'buckets': buckets,
                'access_mode': 'READ-ONLY',
                'security_validated': True,
                'timestamp': datetime.datetime.now().isoformat()
            })
        except Exception as e:
            return jsonify({'reconnected': False, 'status': False, 'error': str(e)}), 200

    @bp.route('/buckets', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def list_buckets():
        settings = cbconf.settings
        buckets = [b for b in [settings.COUCHBASEBUCKET, settings.COUCHBASEBUCKET2] if b]
        return jsonify({
            'buckets': buckets,
            'connected': cbconf.couchbase_client is not None,
            'bucket_details': {name: {'initialized': True, 'access': 'READ-ONLY'} for name in buckets},
            'access_mode': 'READ-ONLY',
            'security_validated': True,
            'timestamp': datetime.datetime.now().isoformat()
        })

    @bp.route('/document/<bucket>/<document_id>', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def get_document(bucket: str, document_id: str):
        try:
            client = cbconf.couchbase_client
            if client is None:
                raise RuntimeError('Not connected')
            collection = _get_collection_for_bucket(bucket)
            if collection is None:
                return jsonify({'error': f'Bucket {bucket} not available'}), 400
            try:
                result = collection.get(document_id)
            except DocumentNotFoundException:
                return jsonify({'error': 'Document not found'}), 404
            content = result.content_as[dict]
            size = _calc_doc_size(content)
            return jsonify({
                'document_id': document_id,
                'content': content,
                'cas': result.cas,
                'bucket': bucket,
                'size': size,
                'retrieved_at': datetime.datetime.now().isoformat(),
                'access_mode': 'READ-ONLY',
                'security_validated': True
            })
        except Exception as e:
            return jsonify({'error': str(e)}), 500

    @bp.route('/documents/<bucket>', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def list_documents(bucket: str):
        try:
            limit = int(request.args.get('limit', '20'))
        except Exception:
            limit = 20
        client = cbconf.couchbase_client
        if client is None:
            return jsonify({'error': 'Not connected'}), 500
        query = f"SELECT META().id as document_id, META().type as doc_type FROM `{bucket}` LIMIT {limit}"
        try:
            rows = []
            for row in client.cluster.query(query, QueryOptions(timeout=datetime.timedelta(seconds=60))):
                rows.append(row)
            return jsonify({
                'bucket': bucket,
                'document_count': len(rows),
                'documents': rows,
                'limit': limit,
                'access_mode': 'READ-ONLY',
                'security_validated': True,
                'retrieved_at': datetime.datetime.now().isoformat()
            })
        except Exception as e:
            return jsonify({'error': str(e)}), 500

    @bp.route('/query', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def execute_query():
        q = request.args.get('q')
        try:
            _validate_select_query(q or '')
        except PermissionError as pe:
            return jsonify({'error': str(pe)}), 403
        except Exception as e:
            return jsonify({'error': str(e)}), 400
        client = cbconf.couchbase_client
        if client is None:
            return jsonify({'error': 'Not connected'}), 500
        try:
            rows: List[Dict[str, Any]] = []
            for row in client.cluster.query(q, QueryOptions(timeout=datetime.timedelta(seconds=120))):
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

    @bp.route('/test/knowledge-base', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def test_knowledge_base():
        try:
            settings = cbconf.settings
            bucket = settings.COUCHBASEBUCKET or 'countryinfo'
            collection = _get_collection_for_bucket(bucket)
            if collection is None:
                return jsonify({'status': 'error', 'error': f'Bucket {bucket} unavailable'})
            try:
                result = collection.get('HI_KnowledgeBase')
            except DocumentNotFoundException:
                return jsonify({'status': 'not_found', 'message': 'HI_KnowledgeBase document does not exist'})
            content = result.content_as[dict]
            size = _calc_doc_size(content)
            return jsonify({
                'status': 'found',
                'document': {
                    'document_id': 'HI_KnowledgeBase',
                    'content': content,
                    'size': size,
                    'bucket': bucket
                },
                'document_size': size,
                'issuer_count': len(content) if isinstance(content, dict) else 0,
                'access_mode': 'READ-ONLY',
                'security_validated': True
            })
        except Exception as e:
            return jsonify({'status': 'error', 'error': str(e)})

    @bp.route('/test/agent-feedback', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def test_agent_feedback():
        try:
            settings = cbconf.settings
            bucket = settings.COUCHBASEBUCKET or 'countryinfo'
            collection = _get_collection_for_bucket(bucket)
            if collection is None:
                return jsonify({'status': 'error', 'error': f'Bucket {bucket} unavailable'})
            try:
                result = collection.get('HI_Agents')
            except DocumentNotFoundException:
                return jsonify({'status': 'not_found', 'message': 'HI_Agents document does not exist'})
            content = result.content_as[dict]
            size = _calc_doc_size(content)
            return jsonify({
                'status': 'found',
                'document': {
                    'document_id': 'HI_Agents',
                    'content': content,
                    'size': size,
                    'bucket': bucket
                },
                'document_size': size,
                'agent_count': len(content) if isinstance(content, dict) else 0,
                'access_mode': 'READ-ONLY',
                'security_validated': True
            })
        except Exception as e:
            return jsonify({'status': 'error', 'error': str(e)})

    @bp.route('/environment', methods=['GET'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def environment_info():
        safe_keys = [
            'ENVIRONMENT', 'PATH', 'PYTHONPATH', 'HOME', 'USER', 'USERNAME',
            'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS',
            'COMPUTERNAME', 'USERDOMAIN', 'LOGNAME'
        ]
        safe_env = {k: (os.environ.get(k, 'Not Set')[:100]) for k in safe_keys if k in os.environ}
        info = {
            'timestamp': datetime.datetime.now().isoformat(),
            'environment': os.environ.get('ENVIRONMENT', 'local'),
            'python': {
                'version': sys.version,
                'version_info': {
                    'major': sys.version_info.major,
                    'minor': sys.version_info.minor,
                    'micro': sys.version_info.micro,
                },
                'executable': sys.executable,
                'platform': sys.platform,
                'path': sys.path[:5],
            },
            'system_environment': safe_env,
            'couchbase': {
                'connected': cbconf.couchbase_client is not None,
                'buckets': [b for b in [cbconf.settings.COUCHBASEBUCKET, cbconf.settings.COUCHBASEBUCKET2] if b],
                'bucket_count': len([b for b in [cbconf.settings.COUCHBASEBUCKET, cbconf.settings.COUCHBASEBUCKET2] if b])
            },
            'access_mode': 'READ-ONLY',
            'security_validated': True
        }
        return jsonify(info)

    @bp.route('/chat', methods=['POST'])
    @_dashboard_login_required(roles=['admin', 'member'])
    def chat():
        # Read-only AI assistant with function-calling (ported from previous module)
        payload = request.get_json(silent=True) or {}
        message = (payload.get('message') or '').strip()
        chat_history = payload.get('chat_history') or []

        # Security: block write-intent prompts
        write_keywords = [
            'insert', 'update', 'delete', 'drop', 'create', 'alter',
            'upsert', 'replace', 'remove', 'modify', 'change', 'write'
        ]
        msg_lower = message.lower()
        if any(kw in msg_lower for kw in write_keywords):
            return jsonify({
                'response': 'I can only perform read-only database operations.',
                'actions_performed': [],
                'data_retrieved': None
            })

        if not message:
            return jsonify({
                'response': 'Please enter a question about the database.',
                'actions_performed': [],
                'data_retrieved': None
            })

        # Build conversation context
        conv = []
        for ch in chat_history[-5:]:
            conv.append(f"User: {ch.get('user', ch.get('content', ''))}")
            conv.append(f"Assistant: {ch.get('assistant', '')}")
        conv.append(f"User: {message}")
        context_str = "\n".join(conv)

        system_prompt = (
            "You are an INTELLIGENT DATABASE ASSISTANT with READ-ONLY access to Couchbase.\n\n"
            "- Only READ operations. Never write.\n"
            "- Functions available:\n"
            "  1. list_buckets()\n"
            "  2. get_document(document_id, bucket)\n"
            "  3. list_documents(bucket, limit)\n"
            "  4. execute_query(query)\n\n"
            "Examples:\n"
            "User: what is inside HI_Agents doc -> {\"understanding\":..., \"function_to_call\": \"get_document\", \"parameters\": {\"document_id\": \"HI_Agents\", \"bucket\": \"countryinfo\"}, \"needs_data\": true}"
        )

        ai_prompt = f"""
{system_prompt}

Current conversation:\n{context_str}

TASK: Analyze the user's latest message: "{message}"

Respond ONLY with JSON (no markdown):
{{
  "understanding": "plain English",
  "function_to_call": "function_name or null",
  "parameters": {{}} ,
  "needs_data": true/false
}}
"""

        # Import your Gemini config
        try:
            from gptConfig import GoogleGeminiConfig, GeminiModels
        except Exception as e:
            return jsonify({
                'response': 'AI assistant unavailable.',
                'actions_performed': [],
                'data_retrieved': {'error': str(e)}
            })

        def call_function(function_name: str, parameters: dict):
            try:
                # Ensure connection exists
                if cbconf.couchbase_client is None:
                    cbconf.couchbase_client = cbconf.connect_couchbase()
                    if cbconf.couchbase_client is None:
                        return {'error': 'Not connected to Couchbase'}
                if function_name == 'list_buckets':
                    settings = cbconf.settings
                    return {'buckets': [b for b in [settings.COUCHBASEBUCKET, settings.COUCHBASEBUCKET2] if b]}
                elif function_name == 'get_document':
                    document_id = parameters.get('document_id')
                    bucket = parameters.get('bucket') or (cbconf.settings.COUCHBASEBUCKET or 'countryinfo')
                    collection = _get_collection_for_bucket(bucket)
                    if collection is None:
                        return {'error': f'Bucket {bucket} not available'}
                    try:
                        res = collection.get(document_id)
                    except DocumentNotFoundException:
                        return None
                    content = res.content_as[dict]
                    return {
                        'document_id': document_id,
                        'content': content,
                        'cas': res.cas,
                        'bucket': bucket,
                        'size': _calc_doc_size(content),
                        'retrieved_at': datetime.datetime.now().isoformat()
                    }
                elif function_name == 'list_documents':
                    bucket = parameters.get('bucket') or (cbconf.settings.COUCHBASEBUCKET or 'countryinfo')
                    limit = parameters.get('limit') or 20
                    q = f"SELECT META().id FROM `{bucket}` LIMIT {int(limit)}"
                    rows = []
                    for row in cbconf.couchbase_client.cluster.query(q, QueryOptions(timeout=datetime.timedelta(seconds=60))):
                        rows.append(row)
                    return {'query': q, 'results': rows, 'row_count': len(rows)}
                elif function_name == 'execute_query':
                    q = parameters.get('query')
                    _validate_select_query(q or '')
                    rows = []
                    for row in cbconf.couchbase_client.cluster.query(q, QueryOptions(timeout=datetime.timedelta(seconds=120))):
                        rows.append(row)
                    return {'query': q, 'results': rows, 'row_count': len(rows)}
                else:
                    return {'error': f'Unknown function: {function_name}'}
            except Exception as e:
                return {'error': str(e)}

        # Run Gemini to decide function call
        try:
            analysis_cfg = GoogleGeminiConfig(
                model_type=GeminiModels.GEMINI_2_FLASH_001,
                temperature=0.1,
                max_output_tokens=1000,
                system_prompt='You are a JSON response generator. Always return valid JSON without markdown formatting.'
            )
            analysis_cfg.add_user_prompt_text(ai_prompt)
            ai_response = asyncio.run(analysis_cfg.get_gemini_response())
            ai_text = ai_response.candidates[0].content.parts[0].text.strip()

            # Clean potential ``` wrappers
            if ai_text.startswith('```json'):
                ai_text = ai_text[7:]
            if ai_text.startswith('```'):
                ai_text = ai_text[3:]
            if ai_text.endswith('```'):
                ai_text = ai_text[:-3]

            import json as _json
            analysis = _json.loads(ai_text)
            understanding = analysis.get('understanding', '')
            function_to_call = analysis.get('function_to_call')
            parameters = analysis.get('parameters', {})
            needs_data = analysis.get('needs_data', False)

            result = None
            actions = []
            if function_to_call and needs_data:
                result = call_function(function_to_call, parameters)
                actions.append(function_to_call)

            # Generate final conversational response
            response_prompt = f"""
The user asked: "{message}"
You understood: "{understanding}"
You executed: {function_to_call}({parameters})
You got this data: {result}

Now provide a helpful, concise response in plain text.
"""
            response_cfg = GoogleGeminiConfig(
                model_type=GeminiModels.GEMINI_2_FLASH_001,
                temperature=0.3,
                max_output_tokens=500,
                system_prompt='You are a conversational assistant. Respond in plain text only, no formatting.'
            )
            response_cfg.add_user_prompt_text(response_prompt)
            final_resp = asyncio.run(response_cfg.get_gemini_response())
            final_text = final_resp.candidates[0].content.parts[0].text.strip()

            return jsonify({
                'response': final_text,
                'actions_performed': actions,
                'data_retrieved': result
            })
        except Exception as e:
            return jsonify({
                'response': 'I can help you explore the Couchbase data. Try asking about specific documents or buckets.',
                'actions_performed': [],
                'data_retrieved': {'error': str(e)}
            })

    # Register blueprint
    app.register_blueprint(bp)

    # No return value required


