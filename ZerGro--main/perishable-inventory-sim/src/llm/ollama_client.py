
import json
import os
import re
import urllib.request
import urllib.error


class OllamaClient:

    def __init__(
        self,
        model=None,
        base_url=None,
        timeout=180
    ):

        self.model = model or os.environ.get(
            "OLLAMA_MODEL",
            "qwen3.5:4b"
        )
        self.base_url = (
            base_url
            or os.environ.get("OLLAMA_HOST")
            or "http://127.0.0.1:11434"
        ).rstrip("/")
        self.timeout = timeout

        print("Ollama Client initialized successfully.")

    def request(self, endpoint, payload=None):

        url = self.base_url + endpoint

        data = None

        if payload is not None:
            data = json.dumps(payload).encode("utf-8")

        request = urllib.request.Request(
            url,
            data=data,
            headers={
                "Content-Type": "application/json"
            },
            method="POST" if payload is not None else "GET"
        )

        with urllib.request.urlopen(
            request,
            timeout=self.timeout
        ) as response:

            return json.loads(
                response.read().decode("utf-8")
            )

    def check_connection(self):

        try:

            response = self.request("/api/tags")

            models = [
                model["name"]
                for model in response.get("models", [])
            ]

            return {
                "connected": True,
                "model_available": self.model in models,
                "selected_model": self.model,
                "available_models": models,
                "error": None
            }

        except Exception as error:

            return {
                "connected": False,
                "model_available": False,
                "selected_model": self.model,
                "available_models": [],
                "error": str(error)
            }

    def clean_response(self, text):

        text = re.sub(
            r"<think>.*?</think>",
            "",
            text,
            flags=re.DOTALL | re.IGNORECASE
        )

        if "</think>" in text.lower():

            text = re.split(
                r"</think>",
                text,
                flags=re.IGNORECASE
            )[-1]

        if "<think>" in text.lower():
            return ""

        return text.strip()

    def generate(
       self,
       prompt,
       system_prompt=None,
       json_mode=False,
       max_tokens=512,
       json_schema=None
):

        if not isinstance(prompt, str) or not prompt.strip():

            return {
                "success": False,
                "response": "",
                "error": "Prompt cannot be empty."
            }

        payload = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "think": False,
            "keep_alive": "5m",
            "options": {
                "temperature": 0,
                "num_predict": max_tokens,
                "num_ctx": 4096
            }
        }

        if system_prompt:

            payload["system"] = system_prompt

        if json_schema is not None:

            payload["format"] = json_schema

        elif json_mode:

            payload["format"] = "json"

        try:

            result = self.request(
                "/api/generate",
                payload
            )

            if result.get("error"):

                raise ValueError(result["error"])

            if result.get("done_reason") == "length":

                raise ValueError(
                    "Model response was truncated."
                )

            text = self.clean_response(
                result.get("response", "")
            )

            if not text:

                raise ValueError(
                    "Ollama returned an empty response."
                )

            parsed_response = None

            if json_mode:

                parsed_response = json.loads(text)

            return {
                "success": True,
                "model": self.model,
                "response": text,
                "parsed_response": parsed_response,
                "duration_seconds": round(
                    result.get("total_duration", 0)
                    / 1_000_000_000,
                    2
                ),
                "generated_tokens": result.get(
                    "eval_count", 0
                ),
                "error": None
            }

        except Exception as error:

            return {
                "success": False,
                "model": self.model,
                "response": "",
                "parsed_response": None,
                "error": str(error)
            }
