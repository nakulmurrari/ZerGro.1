
import copy

from src.llm.ollama_client import OllamaClient
from src.llm.prompt_builder import PromptBuilder
from src.llm.response_validator import ResponseValidator


class ExplanationAgent:

    def __init__(self, client=None):

        self.client = (
            client if client is not None
            else OllamaClient()
        )

        self.builder = PromptBuilder()

        self.validator = ResponseValidator()

        print("Explanation Agent initialized successfully.")

    def build_action_summary(self, context):

        action_type = context["action_type"]

        product = context.get(
            "product_name",
            context.get("sku_id", "Product")
        )

        if action_type == "Replenishment":

            return (
                f"Order {context['quantity']} units "
                f"of {product} for "
                f"{context['store_id']}."
            )

        elif action_type == "Markdown":

            return (
                f"Apply a {context['discount']}% "
                f"markdown to {product} at "
                f"{context['store_id']}."
            )

        elif action_type == "Transfer":

            return (
                f"Transfer {context['quantity']} units "
                f"of {product} from "
                f"{context['source_store']} to "
                f"{context['destination_store']}."
            )

        raise ValueError("Unsupported action type.")

    def build_result(
        self,
        prompt_data,
        explanation,
        source,
        fallback_reason=None,
        duration=0
    ):

        context = prompt_data["context"]

        requires_inspection = bool(
            context.get("requires_inspection", False)
        )

        if requires_inspection:

            approval_message = (
                "Action blocked pending product inspection."
            )

        else:

            approval_message = (
                "Human approval and execution validation "
                "are required before execution."
            )

        impact_fields = [
            "expected_profit_change",
            "expected_waste_reduction",
            "expected_stockout_reduction",
            "utility_gain",
            "stress_urgent_waste_reduction"
        ]

        expected_impact = {
            field: context.get(field)
            for field in impact_fields
        }

        return {
            "agent": "Explanation Agent",
            "action_id": context["action_id"],
            "action_type": context["action_type"],
            "product_name": context.get("product_name"),
            "date": context.get("date"),

            "action_summary": self.build_action_summary(
                context
            ),

            "recommendation": copy.deepcopy(context),

            "reasons": explanation["reasons"],
            "risks": explanation["risks"],
            "reason_ids": explanation["reason_ids"],
            "risk_ids": explanation["risk_ids"],

            "expected_impact": expected_impact,

            "impact_note": (
                "Expected impacts are simulated estimates, "
                "not guaranteed outcomes."
            ),

            "explanation_source": source,

            "llm_model": (
                self.client.model
                if source == "Ollama"
                else None
            ),

            "llm_used": source == "Ollama",
            "fallback_used": source == "Fallback",
            "fallback_reason": fallback_reason,
            "duration_seconds": duration,

            "requires_approval": True,
            "requires_inspection": requires_inspection,

            "approval_status": context.get(
                "approval_status",
                "Pending"
            ),

            "approval_message": approval_message,

            "status": "success"
        }

    def fallback(
        self,
        prompt_data,
        reason
    ):

        explanation = self.validator.fallback(
            prompt_data
        )

        return self.build_result(
            prompt_data=prompt_data,
            explanation=explanation,
            source="Fallback",
            fallback_reason=reason
        )

    def explain(self, action, use_llm=True):

        # Protect the original recommendation

        original_action = copy.deepcopy(action)

        try:

            prompt_data = self.builder.build(
                original_action
            )

            # Validate required action summary fields

            self.build_action_summary(
                prompt_data["context"]
            )

            # Generate JSON Schema for this action

            schema = self.builder.build_schema(
                prompt_data
            )

        except (ValueError, KeyError, TypeError) as error:

            return {
                "agent": "Explanation Agent",
                "status": "error",
                "error": str(error)
            }

        # Allow deterministic explanations without Ollama

        if not use_llm:

            return self.fallback(
                prompt_data,
                "LLM generation disabled."
            )

        try:

            # Check Ollama availability

            connection = self.client.check_connection()

            if not connection.get("connected"):

                return self.fallback(
                    prompt_data,
                    "Ollama server unavailable."
                )

            if not connection.get("model_available"):

                return self.fallback(
                    prompt_data,
                    "Selected Ollama model unavailable."
                )

            # Generate schema-constrained explanation

            result = self.client.generate(
                prompt=prompt_data["prompt"],
                system_prompt=prompt_data["system_prompt"],
                json_mode=True,
                max_tokens=512,
                json_schema=schema
            )

            if not result.get("success"):

                error_message = (
                    result.get("error")
                    or "LLM generation failed."
                )

                print(
                    "Ollama generation failed:",
                    error_message
                )

                return self.fallback(
                    prompt_data,
                    error_message
                )

            # Validate generated JSON

            validation = self.validator.validate(
                result.get("parsed_response"),
                prompt_data
            )

            if not validation["valid"]:

                print(
                    "LLM validation failed:",
                    validation["reason"]
                )

                print(
                    "Raw LLM response:",
                    result.get("parsed_response")
                )

                return self.fallback(
                    prompt_data,
                    validation["reason"]
                )

            # Return only validated evidence

            print(
                "LLM explanation validated:",
                prompt_data["context"]["action_id"]
            )

            return self.build_result(
                prompt_data=prompt_data,
                explanation=validation[
                    "validated_response"
                ],
                source="Ollama",
                duration=result.get(
                    "duration_seconds", 0
                )
            )

        except Exception as error:

            print(
                "Explanation Agent error:",
                str(error)
            )

            return self.fallback(
                prompt_data,
                str(error)
            )

    def explain_plan(
        self,
        plan,
        use_llm=True,
        max_llm_actions=3
    ):

        explanations = []

        llm_count = 0

        fallback_count = 0

        error_count = 0

        actions = plan.get(
            "selected_actions", []
        )

        for index, action in enumerate(actions):

            enable_llm = (
                use_llm
                and index < max_llm_actions
            )

            result = self.explain(
                action,
                use_llm=enable_llm
            )

            explanations.append(result)

            if result.get("llm_used"):

                llm_count += 1

            elif result.get("fallback_used"):

                fallback_count += 1

            else:

                error_count += 1

        return {
            "agent": "Explanation Agent",
            "date": plan.get("date"),
            "total_actions": len(actions),
            "llm_explanations": llm_count,
            "fallback_explanations": fallback_count,
            "failed_explanations": error_count,
            "explanations": explanations,
            "requires_approval": True,

            "status": (
                "success"
                if error_count == 0
                else "partial_success"
            )
        }
