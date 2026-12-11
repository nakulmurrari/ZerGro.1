
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent

DATA_PATH = (
    ROOT / "data" / "raw"
    / "shelf_life"
    / "fruit_spoilage"
    / "Fruit Spoilage Prediction.csv"
)

df = pd.read_csv(DATA_PATH)

print("\n===== DATASET INFORMATION =====")

print("Total records:", len(df))
print("Total columns:", len(df.columns))
print("Duplicate records:", df.duplicated().sum())

print("\n===== MISSING VALUES =====")

print(df.isnull().sum())

print("\n===== FRUIT TYPES =====")

print(df["Fruit"].value_counts(dropna=False))

print("\n===== TARGET CLASSES =====")

print(df["Class"].value_counts(dropna=False))

print("\n===== EXACT CLASS LABELS =====")

for label in df["Class"].unique():
    print(repr(label))

print("\n===== FRUIT AND CLASS DISTRIBUTION =====")

print(pd.crosstab(df["Fruit"], df["Class"]))

print("\n===== NUMERICAL STATISTICS =====")

print(df.describe().to_string())

print("\n===== FEATURE RANGES =====")

numeric_columns = [
    "Temp",
    "Humid (%)",
    "Light (Fux)",
    "CO2 (pmm)"
]

for column in numeric_columns:

    print(
        column,
        "| Minimum:", df[column].min(),
        "| Maximum:", df[column].max()
    )

print("\n===== CONFLICTING LABELS =====")

features = [
    "Fruit",
    "Temp",
    "Humid (%)",
    "Light (Fux)",
    "CO2 (pmm)"
]

conflicts = (
    df.groupby(features)["Class"]
    .nunique()
)

print(
    "Identical feature groups with different labels:",
    (conflicts > 1).sum()
)

print("\n===== VALIDATION COMPLETED =====")
