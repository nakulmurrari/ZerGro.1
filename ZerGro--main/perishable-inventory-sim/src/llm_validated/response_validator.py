
import json


class ResponseValidator:

    def __init__(self):

        self.required_fields = {
            "action_id",
            "action_type",
            "reason_ids",
            "risk_ids",
            "requires_approval"
        }

        print("Response Validator initialized successfully.")

    def failure(self, reason):

        return {
            "valid": False,
            "reason": reason,
            "validated_response": None
        }

    def validate(self, response, prompt_data):

        # Parse JSON response

        if isinstance(response, str):

            try:

                response = json.loads(response)

            except (ValueError, TypeError):

                return self.failure(
                    "Invalid JSON response."
                )

        if not isinstance(response, dict):

            return self.failure(
                "Response must be a JSON object."
            )

        # Check required fields

        if set(response.keys()) != self.required_fields:

            return self.failure(
                "Missing or unauthorized response fields."
            )

        context = prompt_data["context"]

        evidence = prompt_data["evidence"]

        risks = prompt_data["risks"]

        mandatory_risks = set(
            prompt_data["mandatory_risk_ids"]
        )

        # Validate action identity

        if response["action_id"] != context["action_id"]:

            return self.failure(
                "Action ID was changed."
            )

        if response["action_type"] != context["action_type"]:

            return self.failure(
                "Action type was changed."
            )

        # Human approval is mandatory

        if response["requires_approval"] is not True:

            return self.failure(
                "Human approval cannot be bypassed."
            )

        reason_ids = response["reason_ids"]

        risk_ids = response["risk_ids"]

        # Validate evidence list

        if not isinstance(reason_ids, list):

            return self.failure(
                "Reason IDs must be a list."
            )

        if not isinstance(risk_ids, list):

            return self.failure(
                "Risk IDs must be a list."
            )

        if not reason_ids:

            return self.failure(
                "At least one reason is required."
            )

        if not all(
            isinstance(item, str)
            for item in reason_ids + risk_ids
        ):

            return self.failure(
                "Evidence IDs must be strings."
            )

        # Reject duplicate evidence

        if len(reason_ids) != len(set(reason_ids)):

            return self.failure(
                "Duplicate reason IDs."
            )

        if len(risk_ids) != len(set(risk_ids)):

            return self.failure(
                "Duplicate risk IDs."
            )

        # Reject invented evidence

        for reason_id in reason_ids:

            if reason_id not in evidence:

                return self.failure(
                    f"Unsupported evidence: {reason_id}"
                )

        for risk_id in risk_ids:

            if risk_id not in risks:

                return self.failure(
                    f"Unsupported risk: {risk_id}"
                )

        # Ensure mandatory risks are included

        missing_risks = mandatory_risks - set(risk_ids)

        if missing_risks:

            return self.failure(
                "Mandatory risks omitted: "
                + ", ".join(sorted(missing_risks))
            )

        # Ensure inspection warning is preserved

        if context.get("requires_inspection"):

            if "R04" not in risk_ids:

                return self.failure(
                    "Inspection warning cannot be removed."
                )

        # Build explanation using trusted evidence

        validated_response = {
            "action_id": context["action_id"],
            "action_type": context["action_type"],
            "reason_ids": reason_ids.copy(),
            "risk_ids": risk_ids.copy(),
            "reasons": [
                evidence[item]
                for item in reason_ids
            ],
            "risks": [
                risks[item]
                for item in risk_ids
            ],
            "requires_approval": True,
            "requires_inspection": bool(
                context.get("requires_inspection", False)
            )
        }

        return {
            "valid": True,
            "reason": "Response passed all validation checks.",
            "validated_response": validated_response
        }

    def fallback(self, prompt_data):

        context = prompt_data["context"]

        evidence = prompt_data["evidence"]

        risks = prompt_data["risks"]

        # Use trusted evidence without depending on Ollama

        return {
            "action_id": context["action_id"],
            "action_type": context["action_type"],
            "reason_ids": list(evidence.keys()),
            "risk_ids": list(risks.keys()),
            "reasons": list(evidence.values()),
            "risks": list(risks.values()),
            "requires_approval": True,
            "requires_inspection": bool(
                context.get("requires_inspection", False)
            )
        }
