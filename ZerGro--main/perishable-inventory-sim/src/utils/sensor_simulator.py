
class SensorSimulator:

    def __init__(self):

        self.supported_products = [
            "banana",
            "tomato"
        ]

        # Synthetic storage conditions for demo
        self.store_conditions = {

            "S001": {
                "temperature": 25,
                "humidity": 89,
                "light": 20.17,
                "co2": 388
            },

            "S002": {
                "temperature": 24,
                "humidity": 95,
                "light": 14.83,
                "co2": 370
            },

            "S003": {
                "temperature": 23,
                "humidity": 90,
                "light": 12.62,
                "co2": 316
            },

            "S004": {
                "temperature": 26,
                "humidity": 95,
                "light": 18.5,
                "co2": 410
            }
        }

    def get_readings(self, store_id, product_name):

        product_name = (
            str(product_name).strip().lower()
        )

        if product_name not in self.supported_products:
            return None

        if store_id not in self.store_conditions:
            return None

        return self.store_conditions[store_id].copy()
