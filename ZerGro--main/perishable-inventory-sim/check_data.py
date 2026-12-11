import pandas as pd
from src.config.settings import NUM_STORES, NUM_SKUS

products = pd.read_csv("data/synthetic/product_master.csv")
stores = pd.read_csv("data/synthetic/store_master.csv")

print("PRODUCT MASTER")
print(products.to_string(index=False))

print("\nSTORE MASTER")
print(stores.to_string(index=False))

assert len(products) == NUM_SKUS
assert len(stores) == NUM_STORES
assert products["sku_id"].is_unique
assert stores["store_id"].is_unique
assert not products.isnull().any().any()
assert not stores.isnull().any().any()

print("\nTotal products:", len(products))
print("Total stores:", len(stores))

print("\nData validation successful!")