#!/usr/bin/env python3
"""
Session Data Extractor Script
Processes session IDs through multiple APIs and outputs results to JSON
"""

import requests
import json
import time
from typing import List, Dict, Any, Optional
from couchbaseconfig import couchbase_client
import couchbase.subdocument as SD
import os

if os.getenv("ENVIRONMENT") == "stage1":
    S3_API_URL = os.getenv("S3_API_URL_stage1")
elif os.getenv("ENVIRONMENT") == "stage2":
    S3_API_URL = os.getenv("S3_API_URL_stage2")
elif os.getenv("ENVIRONMENT") == "prod":
    S3_API_URL = os.getenv("S3_API_URL_prod")


def get_file(sessionid): 
    
    session_doc = couchbase_client.collection_phonebook.lookup_in(f"L.{sessionid}", [SD.get("file.mhtmlhashkey")])
    # mhtmlhashkey = session_doc["file"]["mhtmlhashkey"]
    mhtmlhashkey = session_doc.content_as[dict](0) if session_doc.exists(0) else None
    if not mhtmlhashkey:
        raise Exception("No filename found in mhtmlhashkey.")
    
    filename = next((key for key in mhtmlhashkey if key.endswith('.pdf')), next(iter(mhtmlhashkey), None))
    print(f"filename hashkey found")

    if not filename:
        print("No filename found in mhtmlhashkey.")
        raise Exception("No filename found in mhtmlhashkey.")

    location_url = f"{S3_API_URL}/uploadKyc-2.0/downloadmhtfile?docid={sessionid}&filename={filename}"
    return location_url
    

    
class SessionDataExtractor:
    def __init__(self, run_from_json: bool = False):
        self.bearer_token = "eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJkaXJvbGFic0BnbWFpbC5jb20iLCJhcGlrZXkiOiIzNjE1NmNjODM5YmE5NzI3MmJjNDI2ZDc5YzcyYTQxZiIsImlhdCI6MTY1MTY3MDkzOX0.17jQ1btOzBpCObAxC7SBkI9rmXJML7j1UH_oJpVxcvb2tOHlXisQ3ouM6Tst9GjnuDIoF7rvpkqBRhGDu8Q4rQ"
        self.session = requests.Session()
        self.json_file = os.path.join(os.path.dirname(__file__), 'session_data_results.json')
        self.results = []
        self.initialize_json()
        self.data_from_json=[]

        if run_from_json:
            self.session_ids_json = os.path.join(os.path.dirname(__file__), 'session_ids.json')
            if os.path.exists(self.session_ids_json):
                with open(self.session_ids_json, 'r', encoding='utf-8') as f:
                    self.data_from_json = json.load(f)

    
    def initialize_json(self):
        """Initialize JSON file"""
        self.results = []
        # Create empty JSON file immediately
        self.save_results_to_json()
        print(f"Initialized JSON output file: {self.json_file}")
    
    def get_pdf_location(self, template_id: str) -> tuple[Optional[str], Optional[str], Optional[Dict]]:
        """
        Get PDF template information using the new endpoint
        Returns tuple of (location, extraction_type, object_data)
        """
        url = S3_API_URL + "/IdMaster-2.0/link/getpdftemplate"
        headers = {
            'Authorization': f'Bearer {self.bearer_token}',
            'Content-Type': 'application/json'
        }
        payload = {
            "ids": [template_id]
        }
        
        try:
            print(f"Getting PDF template for template ID: {template_id}")
            response = self.session.post(url, headers=headers, json=payload)
            response.raise_for_status()
            
            response_data = response.json()
            
            # Handle response format - assuming it returns an array
            if isinstance(response_data, list) and len(response_data) > 0:
                data = response_data[0]
            elif isinstance(response_data, dict):
                data = response_data
            else:
                print(f"✗ Unexpected response format for template {template_id}")
                return None, None, None
            
            location = data.get('location')
            
            # Determine extraction type
            extraction_type = "unknown"
            object_data = {}
            if "template" in data:
                template = data["template"]
                if "responsefromchatgpt" in template and template["responsefromchatgpt"] == True:
                    extraction_type = "chatgpt"
                elif "responsefromagents" in template and template["responsefromagents"] == True:
                    extraction_type = "Agents"

                # get objects
                if "objects" in template:
                    objects = template["objects"]
                    # object is a an array, for each key 'name''s value, i want the key name , and the systemPrompts, if feedbackKnowledgeBase is present, give that too make it a json content
                    for obj in objects:
                        object_data[obj["name"]] = {
                            "feedbackKnowledgeBase": obj.get("feedbackKnowledgeBase", None)
                        }

            if location:
                print(f"✓ Found PDF location: {location}, extraction type: {extraction_type}")
                return location, extraction_type, object_data
            else:
                print(f"✗ No location found in template response for {template_id}")
                return None, None, None
                
        except requests.RequestException as e:
            print(f"✗ Error getting PDF template for {template_id}: {e}")
            return None, None, None
        except json.JSONDecodeError as e:
            print(f"✗ JSON decode error for template {template_id}: {e}")
            return None, None, None
    
    def get_hi_agent_data(self, session_id: str) -> tuple[Optional[Dict], Optional[str], Optional[str]]:
        """
        Second API call: Get hiAgentData, apikey, and template_id from getlastclickedlink
        Returns tuple of (hiAgentData, apikey, template_id)
        """
        url = S3_API_URL + "/User-2.0/getlastclickedlink"
        headers = {
            'Authorization': f'Bearer {self.bearer_token}',
            'Content-Type': 'application/json'
        }
        payload = {
            "sessionid": session_id
        }
        
        try:
            print(f"Getting HI Agent data for session: {session_id}")
            response = self.session.post(url, headers=headers, json=payload)
            response.raise_for_status()
            
            data = response.json()
            template_id = data.get("file", {}).get("pdftemplate") if data.get("file") else None
            hi_agent_data = {
                "badDocResponse": data.get('badDocData', "didnt run"),
                "hiAgentData": data.get('hiAgentData')
            }
            api_key = data.get('data', {}).get('apikey') if data.get('data') else None
            
            if hi_agent_data and api_key and template_id:
                print(f"✓ Found HI Agent data, API key, and template ID: {template_id}")
                return hi_agent_data, api_key, template_id
            else:
                missing = []
                if not hi_agent_data: missing.append("hiAgentData")
                if not api_key: missing.append("apikey")
                if not template_id: missing.append("template_id")
                print(f"✗ Missing {', '.join(missing)} in response for {session_id}")
                return hi_agent_data, api_key, template_id
                
        except requests.RequestException as e:
            print(f"✗ Error getting HI Agent data for {session_id}: {e}")
            return None, None, None
        except json.JSONDecodeError as e:
            print(f"✗ JSON decode error for {session_id}: {e}")
            return None, None, None
    
    def get_s3_data(self, session_id: str, api_key: str) -> Optional[Dict]:
        """
        Third API call: Get data from S3 using getDataFromS3
        Returns the S3 data as dictionary
        """
        url = S3_API_URL + "/HI-2.0/getDataFromS3"
        headers = {
            'x-api-key': api_key,
            'Authorization': f'Bearer {self.bearer_token}',
            'Content-Type': 'application/json'
        }
        payload = {
            "docid": session_id,
            "requestFor": "agentextractiondata"
        }
        
        try:
            print(f"Getting S3 data for session: {session_id}")
            response = self.session.post(url, headers=headers, json=payload)
            response.raise_for_status()
            
            data = response.json()["data"]
            print(f"✓ Retrieved S3 data")
            return data
            
        except requests.RequestException as e:
            print(f"✗ Error getting S3 data for {session_id}: {e}")
            return None
        except json.JSONDecodeError as e:
            print(f"✗ JSON decode error for {session_id}: {e}")
            return None
    
    def add_to_results(self, session_id: str, location: Optional[str], extraction_type: Optional[str], object_data: Optional[Dict], hi_agent_data: Optional[Dict], s3_data: Optional[Dict], template_id: Optional[str] = None, status: Optional[str] = "success"):
        """Add session data to results list and save to file immediately"""
        redoid = None
        comment = None

        for item in self.data_from_json:
            if "redoid" in item and item.get("redoid") !=[]:
                if session_id in item["redoid"]:
                    redoid = item["redoid"]
                    comment = item.get("comment")
                    break
                


        result = {
            "session": session_id,
            "template_id": template_id,
            "url_location": location,
            "extraction_type": extraction_type,
            "object_data": object_data,
            "hiAgentData": hi_agent_data,
            "data_on_s3": s3_data,
            "redoid": redoid,
            "comment": comment,
            "status": status
        }
        self.results.append(result)
        
        # Save to file immediately after adding each result
        self.save_results_to_json()
        print(f"✓ Added data for {session_id} to results and saved to file")

    def save_results_to_json(self):
        """Save all results to JSON file"""
        try:
            with open(self.json_file, 'w', encoding='utf-8') as file:
                json.dump(self.results, file, indent=2, ensure_ascii=False)
            print(f"📄 Updated {self.json_file} (Total entries: {len(self.results)})")
        except Exception as e:
            print(f"✗ Error saving to JSON file: {e}")
    
    def process_session(self, session_id: str) -> bool:
        """
        Process a single session ID through all API calls
        Returns True if successful, False otherwise
        """
        print(f"\n{'='*50}")
        print(f"Processing session: {session_id}")
        print(f"{'='*50}")
        
        # Step 1: Get HI Agent data, API key, and template ID
        hi_agent_data, api_key, template_id = self.get_hi_agent_data(session_id)
        if not hi_agent_data or not api_key or not template_id:
            missing = []
            if not hi_agent_data: missing.append("HI Agent data")
            if not api_key: missing.append("API key")
            if not template_id: missing.append("template ID")
            print(f"Skipping {session_id} - missing {', '.join(missing)}")
            self.add_to_results(session_id, None, None, None, hi_agent_data, None, template_id, "failed")
            return False
        
        # Step 2: Get PDF location, extraction type, and object data using template ID
        location, extraction_type, object_data = self.get_pdf_location(template_id)
        location = get_file(session_id)
        print(location)
        if not location:
            print(f"Skipping PDF data for {session_id} - no PDF location found for template {template_id}")
            self.add_to_results(session_id, None, None, object_data, hi_agent_data, None, template_id, "failed")
            return False
        
        # Step 3: Get S3 data
        s3_data = self.get_s3_data(session_id, api_key)
        
        # Add to results
        self.add_to_results(session_id, location, extraction_type, object_data, hi_agent_data, s3_data, template_id)
        
        return True
    
    def process_sessions(self, session_ids: List[str], delay: float = 1.0):
        """
        Process multiple session IDs
        
        Args:
            session_ids: List of session IDs to process
            extract_from_json: If True, extract session aaditonal content from JSON file
        """
        print(f"Starting processing of {len(session_ids)} sessions...")
        print(f"Results will be saved to: {self.json_file}")
        
        successful = 0
        failed = 0
  
        
        for i, session_id in enumerate(session_ids, 1):
            print(f"\nProgress: {i}/{len(session_ids)}")
            
            try:
                if self.process_session(session_id):
                    successful += 1
                else:
                    failed += 1
            except Exception as e:
                print(f"✗ Unexpected error processing {session_id}: {e}")
                failed += 1
                self.add_to_results(session_id, None, None, None, None, None, None, "failed")
            

            # Add delay between requests to avoid rate limiting
            if i < len(session_ids):
                time.sleep(delay)
        
        print(f"\n{'='*50}")
        print(f"Processing complete!")
        print(f"Successful: {successful}")
        print(f"Failed: {failed}")
        print(f"Final results saved to: {self.json_file}")
        print(f"{'='*50}")


# def extract_session_data():
#     """Main function to run the script"""
#     session_ids = []
    
#     # Try to load session IDs from file first
#     try:
#         with open('server_code\session_ids.txt', 'r') as f:
#             session_ids = [line.strip() for line in f if line.strip()]
#         print(f"Loaded {len(session_ids)} session IDs from session_ids.txt")
#     except FileNotFoundError:
#         print("session_ids.txt not found")
#         # Example session IDs - replace with your actual session IDs
       
    
#     if not session_ids:
#         print("Error: No session IDs provided!")
#         print("Please add session IDs to session_ids.txt (one per line) or update the session_ids list in the main() function")
#         return
    
#     print(f"Processing {len(session_ids)} session IDs...")
#     extractor = SessionDataExtractor()
#     extractor.process_sessions(session_ids, delay=1.0)  # 1 second delay between requests

