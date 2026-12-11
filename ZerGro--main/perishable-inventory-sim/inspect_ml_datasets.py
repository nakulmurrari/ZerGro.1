
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "raw"


def inspect_dataset(path, name):

    print("\n" + "=" * 60)
    print(name)
    print("=" * 60)

    if not path.exists():
        print("ERROR: File not found")
        return

    print("File:", path.name)
    print("Size:", round(path.stat().st_size / 1024, 2), "KB")

    try:
        # Read only 1000 rows for initial inspection
        df = pd.read_csv(path, nrows=1000)

        print("\nSample shape:", df.shape)

        print("\nColumns:")
        for column in df.columns:
            print(" -", column)

        print("\nFirst 5 records:")
        print(df.head().to_string(index=False))

        print("\nData types:")
        print(df.dtypes)

        print("\nMissing values in sample:")
        print(df.isnull().sum())

        print("\nUnique values in sample:")
        print(df.nunique())

        print("\nPASS: Dataset inspection completed")

    except Exception as error:
        print("ERROR:", error)


# ==========================================
# MODEL 2: FRUIT SPOILAGE DATASET
# ==========================================

fruit_path = (
    RAW / "shelf_life"
    / "fruit_spoilage"
    / "Fruit Spoilage Prediction.csv"
)

inspect_dataset(
    fruit_path,
    "MODEL 2 - FRUIT SPOILAGE DATASET"
)


# ==========================================
# MODEL 2: BANANA RIPENING DATASET
# ==========================================

banana_folder = (
    RAW / "shelf_life"
    / "banana_ripening"
)

# Find only the first 3 CSV files
# Avoid loading thousands of sensor files
from itertools import islice

banana_files = list(
    islice(banana_folder.rglob("*.csv"), 3)
)

print("\nBanana sample files found:", len(banana_files))

for index, path in enumerate(banana_files, start=1):

    inspect_dataset(
        path,
        f"MODEL 2 - BANANA SAMPLE {index}"
    )


# ==========================================
# MODEL 3: PRICE RESPONSE DATASET
# ==========================================

price_folder = (
    RAW / "price_response"
    / "dunnhumby"
    / "Price-response prediction"
)

required_files = [
    "transaction_data.csv",
    "product.csv",
    "causal_data.csv"
]

for filename in required_files:

    inspect_dataset(
        price_folder / filename,
        f"MODEL 3 - {filename}"
    )


print("\n" + "=" * 60)
print("ALL DATASET INSPECTIONS COMPLETED")
print("=" * 60)
