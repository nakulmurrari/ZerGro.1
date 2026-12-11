from src.config.settings import *

print("ZERGRO - PROJECT CONFIGURATION")
print("=" * 40)

print("Number of stores:", NUM_STORES)
print("Number of SKUs:", NUM_SKUS)
print("Historical days:", HISTORICAL_DAYS)
print("Simulation days:", SIMULATION_DAYS)

print("Historical records:",
      NUM_STORES * NUM_SKUS * HISTORICAL_DAYS)

print("Future records:",
      NUM_STORES * NUM_SKUS * SIMULATION_DAYS)

print("\nUtility Weights:")

for name, weight in WEIGHTS.items():
    print(name, ":", weight * 100, "%")

print("\nPhase 0 completed successfully!")