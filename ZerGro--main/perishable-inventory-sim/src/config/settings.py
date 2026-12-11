PROJECT_NAME = "ZerGro"

NUM_STORES = 4
NUM_SKUS = 10

HISTORICAL_DAYS = 90
TRAINING_DAYS = 75
VALIDATION_DAYS = 15
SIMULATION_DAYS = 14

RANDOM_SEED = 42

STORE_IDS = ["S001", "S002", "S003", "S004"]

SKU_IDS = [
    "P001", "P002", "P003", "P004", "P005",
    "P006", "P007", "P008", "P009", "P010"
]

WEIGHTS = {
    "margin": 0.35,
    "waste": 0.40,
    "availability": 0.25
}

assert len(STORE_IDS) == NUM_STORES
assert len(SKU_IDS) == NUM_SKUS
assert TRAINING_DAYS + VALIDATION_DAYS == HISTORICAL_DAYS
assert abs(sum(WEIGHTS.values()) - 1) < 0.000001