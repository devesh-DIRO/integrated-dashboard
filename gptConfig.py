from enum import Enum
from fastapi import UploadFile
from google import genai
from google.genai import types
import asyncio
import os
import json








class GeminiModelConfig:
    """Configuration class for Gemini model parameters"""
    def __init__(self, model: str, project_id: str, location: str):
        self.model = model
        self.project_id = project_id
        self.location = location

class GeminiModels(Enum):
    """Enum defining available Gemini models and their configurations"""
    GEMINI_2_FLASH_001 = GeminiModelConfig(
        model="gemini-2.0-flash-001",
        project_id=os.getenv("GEMINI_PROJECT_ID"),
        location=os.getenv("GEMINI_LOCATION")
    )
    GEMINI_2_FLASH_LITE = GeminiModelConfig(
        model="gemini-2.0-flash-lite-preview-02-05",
        project_id=os.getenv("GEMINI_PROJECT_ID"),
        location=os.getenv("GEMINI_LOCATION")
    )

class GeminiClientFactory:
    """Factory class for creating Gemini clients"""
    @staticmethod
    def create_client(credentials_str: str) -> genai.Client:
        credentials_json = json.loads(credentials_str)
        credentials_path = "config/gemini-credentials.json"
        os.makedirs(os.path.dirname(credentials_path), exist_ok=True)
        
        with open(credentials_path, "w") as f:
            json.dump(credentials_json, f)
        
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = credentials_path
        
        client = genai.Client(
            vertexai=True,
            project=os.getenv("GEMINI_PROJECT_ID"),
            location=os.getenv('GEMINI_LOCATION')
        )
        
        # os.remove(credentials_path)
        return client

# Create Gemini client using factory
gemini_client = GeminiClientFactory.create_client(os.getenv("GEMINI_SERVICE_ACCOUNT_CREDENTIALS"))

class GoogleGeminiConfig:
    def __init__(self,
                 model_type: GeminiModels,
                 temperature: float = 1.0,
                 max_output_tokens: int = 8192,
                 system_prompt: str | None = None,
                 ):
        """
        Initializes the Google Gemini client with the provided configuration.
        """
        self.conversation_history = []
        self.temperature = temperature
        self.max_output_tokens = max_output_tokens
        self.model_type = model_type
        self.system_prompt = system_prompt
        self.safety_settings = [
            types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH", threshold="OFF"),
            types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="OFF"),
            types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="OFF"),
            types.SafetySetting(category="HARM_CATEGORY_HARASSMENT", threshold="OFF")
        ]
        self.client = gemini_client
        self.tools: list | None = None
        self.response_schema = None
        self.response_mime_type: str | None = self._get_response_mime_type()

    def _get_response_mime_type(self):
        if self.response_schema is not None:
            return "application/json"
        else:
            return None

    def add_google_search_tool(self):
        if self.tools is None:
            self.tools = []
        self.tools.append(types.Tool(google_search=types.GoogleSearch()))

    def add_tool(self, tool: dict):
        """Add a tool to the tools list
        
        Args:
            tool (dict): Tool configuration dictionary that can be either:
                - A Google Search tool specification
                - A custom function tool specification
        """
        pass

    def add_system_prompt(self, system_prompt: str):
        self.system_prompt = system_prompt

    def add_user_prompt_text(self, user_prompt: str):
        """Adds a user text prompt to the conversation history."""
        part = types.Part.from_text(text=user_prompt)
        content = types.Content(role="user", parts=[part])
        self.conversation_history.append(content)
    
    async def add_image_prompt(self, image_file: UploadFile, image_description: str | None = None):
        """Adds an image prompt to the conversation history."""
        image_data = await image_file.read()
        image_part = types.Part.from_bytes(data=image_data, mime_type="image/png")
        text_part = types.Part.from_text(text=image_description) if image_description is not None else types.Part.from_text(text="This is the image that you have to work on.")
        content = types.Content(role="user", parts=[image_part, text_part])
        self.conversation_history.append(content)

    async def add_pdf_prompt(self, pdf_bytes):
        """Adds a PDF file's content to the conversation history."""
        text1 = types.Part.from_text(text="This is the pdf that you have to work on.")
        part = types.Part.from_bytes(data=pdf_bytes, mime_type="application/pdf")
        content = types.Content(role="user", parts=[part, text1])
        self.conversation_history.append(content)
    
    def add_json_schema(self, json_schema):
        self.response_schema = json_schema

    async def get_gemini_response(self):
        """Generates a response from the Gemini model based on the current conversation history."""
        try:
            generate_config = types.GenerateContentConfig(
                system_instruction=self.system_prompt,
                temperature=self.temperature,
                max_output_tokens=self.max_output_tokens,
                response_modalities=["TEXT"],
                safety_settings=self.safety_settings,
                tools=self.tools,
                response_mime_type=self._get_response_mime_type(),
                response_schema=self.response_schema,
                seed=42
            )

            # Add retry logic for any exception
            max_retries = 2
            retry_count = 0
            should_retry = True
            
            while should_retry:
                try:
                    response = self.client.models.generate_content(
                        model=self.model_type.value.model,
                        contents=self.conversation_history,
                        config=generate_config,
                    )
                    
                    should_retry = False  # Success, no need to retry
                    return response
                except Exception as e:
                    if retry_count < max_retries:
                        retry_count += 1
                        
                        # Add delay only for the second retry (when retry_count = 2)
                        if retry_count == 2:
                            print(f"Error occurred: {str(e)}. Retrying ({retry_count}/{max_retries}) in 5 seconds...")
                            await asyncio.sleep(5)
                        else:
                            print(f"Error occurred: {str(e)}. Retrying immediately ({retry_count}/{max_retries})...")
                    else:
                        # We've exhausted retries
                        should_retry = False  # Stop retrying
                        raise e

        except Exception as e:
            print(f"Google Gemini Error: {str(e)}")
            raise e
