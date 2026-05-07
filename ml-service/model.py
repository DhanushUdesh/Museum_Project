"""
ML Model for Museum Crowd Prediction
Uses Random Forest Regressor to predict visitor counts per time slot.
"""

import os
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, r2_score
import joblib
from datetime import datetime, timedelta
from pymongo import MongoClient

MODEL_PATH = os.path.join(os.path.dirname(__file__), 'trained_model.pkl')

STANDARD_TIME_SLOTS = [
    '10:00 AM - 11:30 AM',
    '11:30 AM - 1:00 PM',
    '1:00 PM - 2:30 PM',
    '2:30 PM - 4:00 PM',
    '4:00 PM - 5:30 PM',
    '5:30 PM - 7:00 PM'
]

SLOT_ENCODING = {slot: i for i, slot in enumerate(STANDARD_TIME_SLOTS)}
MAX_CAPACITY = 120


def get_mongodb_uri():
    """Get MongoDB URI from environment or default."""
    return os.environ.get('MONGODB_URI', 'mongodb://museumAdmin@ac-brfjk9r-shard-00-00.hruj3yk.mongodb.net:27017,ac-brfjk9r-shard-00-01.hruj3yk.mongodb.net:27017,ac-brfjk9r-shard-00-02.hruj3yk.mongodb.net:27017/museumdb?ssl=true&replicaSet=atlas-houo2w-shard-0&authSource=admin&retryWrites=true&w=majority')


def fetch_booking_data():
    """Pull booking data from MongoDB."""
    try:
        client = MongoClient(get_mongodb_uri(), serverSelectionTimeoutMS=5000)
        db = client.get_default_database() if '/' in get_mongodb_uri().split('://')[1] else client['museum-booking']
        
        bookings = list(db.bookings.find({}, {
            '_id': 0, 'date': 1, 'timeSlot': 1, 'quantity': 1, 
            'status': 1, 'bookedOn': 1
        }))
        
        client.close()
        print(f"[DATA] Fetched {len(bookings)} bookings from MongoDB")
        return bookings
    except Exception as e:
        print(f"[WARN] Could not connect to MongoDB: {e}")
        return []


def engineer_features(date_str, time_slot):
    """Extract features from date and time slot."""
    try:
        dt = datetime.strptime(date_str, '%Y-%m-%d')
    except (ValueError, TypeError):
        dt = datetime.now()
    
    return {
        'day_of_week': dt.weekday(),           # 0=Monday, 6=Sunday
        'month': dt.month,                      # 1-12
        'day_of_month': dt.day,                 # 1-31
        'is_weekend': 1 if dt.weekday() >= 5 else 0,
        'time_slot_encoded': SLOT_ENCODING.get(time_slot, 0),
        'week_of_year': dt.isocalendar()[1],    # 1-52
    }


def prepare_training_data(bookings):
    """Convert raw bookings into feature matrix and target vector."""
    if not bookings:
        return None, None
    
    # Aggregate bookings by date + time slot
    slot_data = {}
    for b in bookings:
        date = b.get('date', '')
        slot = b.get('timeSlot', '')
        qty = b.get('quantity', 1) or 1
        
        if not date or not slot:
            continue
            
        key = (date, slot)
        slot_data[key] = slot_data.get(key, 0) + qty
    
    if not slot_data:
        return None, None
    
    rows = []
    targets = []
    
    for (date, slot), total_visitors in slot_data.items():
        features = engineer_features(date, slot)
        rows.append(features)
        targets.append(min(total_visitors, MAX_CAPACITY))
    
    df = pd.DataFrame(rows)
    return df, np.array(targets)


def generate_synthetic_data(n_samples=500):
    """Generate synthetic training data for demonstration when real data is insufficient."""
    np.random.seed(42)
    rows = []
    targets = []
    
    base_date = datetime.now() - timedelta(days=180)
    
    for i in range(n_samples):
        # Random date in the past 180 days
        dt = base_date + timedelta(days=np.random.randint(0, 180))
        slot_idx = np.random.randint(0, len(STANDARD_TIME_SLOTS))
        slot = STANDARD_TIME_SLOTS[slot_idx]
        
        features = engineer_features(dt.strftime('%Y-%m-%d'), slot)
        
        # Simulate realistic patterns with varied crowd levels:
        # - Weekends get more visitors
        # - Mid-day slots (1:00-2:30 PM) are busiest
        # - Early morning and late evening are quieter
        # - Summer months (Apr-Jun) are slightly busier
        base = 30
        base += features['is_weekend'] * 15
        
        # Time-of-day effect: peak at mid-day, lower at edges
        slot_effect = [15, 25, 35, 30, 20, 10]  # morning -> evening
        base += slot_effect[slot_idx]
        
        # Seasonal: slight peak in April-June
        base += max(0, 5 - abs(features['month'] - 5)) * 2
        
        # Add noise
        visitors = int(base + np.random.normal(0, 12))
        visitors = max(5, min(visitors, MAX_CAPACITY))
        
        rows.append(features)
        targets.append(visitors)
    
    return pd.DataFrame(rows), np.array(targets)


def train_model():
    """Train the Random Forest model on booking data."""
    print("[TRAIN] Starting model training...")
    
    # Try to fetch real data
    bookings = fetch_booking_data()
    X, y = prepare_training_data(bookings)
    
    data_source = 'real'
    
    # If insufficient real data, use synthetic
    if X is None or len(X) < 10:
        print("[TRAIN] Insufficient real data, using synthetic training data")
        X, y = generate_synthetic_data()
        data_source = 'synthetic'
    
    print(f"[TRAIN] Training on {len(X)} samples ({data_source} data)")
    
    # Split data
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )
    
    # Train Random Forest Regressor
    model = RandomForestRegressor(
        n_estimators=100,
        max_depth=10,
        min_samples_split=5,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )
    
    model.fit(X_train, y_train)
    
    # Evaluate
    y_pred = model.predict(X_test)
    mae = mean_absolute_error(y_test, y_pred)
    r2 = r2_score(y_test, y_pred)
    
    print(f"[OK] Model trained successfully!")
    print(f"   MAE: {mae:.2f} visitors")
    print(f"   R2 Score: {r2:.4f}")
    print(f"   Feature importances: {dict(zip(X.columns, model.feature_importances_.round(3)))}")
    
    # Save model
    model_info = {
        'model': model,
        'data_source': data_source,
        'samples': len(X),
        'mae': mae,
        'r2': r2,
        'trained_at': datetime.now().isoformat(),
        'features': list(X.columns)
    }
    
    joblib.dump(model_info, MODEL_PATH)
    print(f"[SAVE] Model saved to {MODEL_PATH}")
    
    return model_info


def load_model():
    """Load the trained model from disk."""
    if os.path.exists(MODEL_PATH):
        model_info = joblib.load(MODEL_PATH)
        print(f"[LOAD] Loaded trained model (trained at {model_info.get('trained_at', 'unknown')})")
        return model_info
    return None


def classify_crowd(predicted_visitors):
    """Classify crowd level based on predicted visitor count."""
    if predicted_visitors <= 40:
        return 'Low'
    elif predicted_visitors <= 80:
        return 'Medium'
    else:
        return 'High'


def predict_for_date(date_str, model_info=None):
    """Generate predictions for all time slots on a given date."""
    if model_info is None:
        model_info = load_model()
    
    if model_info is None:
        print("[WARN] No trained model available, training now...")
        model_info = train_model()
    
    model = model_info['model']
    predictions = []
    
    for slot in STANDARD_TIME_SLOTS:
        features = engineer_features(date_str, slot)
        feature_df = pd.DataFrame([features])
        
        # Ensure column order matches training
        expected_features = model_info.get('features', list(features.keys()))
        feature_df = feature_df[expected_features]
        
        predicted = model.predict(feature_df)[0]
        predicted = max(0, min(round(predicted), MAX_CAPACITY))
        
        predictions.append({
            'date': date_str,
            'timeSlot': slot,
            'predictedVisitors': int(predicted),
            'crowdLevel': classify_crowd(predicted),
            'maxCapacity': MAX_CAPACITY,
            'occupancyPercent': round((predicted / MAX_CAPACITY) * 100, 1)
        })
    
    return predictions


if __name__ == '__main__':
    # Train and test
    model_info = train_model()
    
    # Predict for tomorrow
    tomorrow = (datetime.now() + timedelta(days=1)).strftime('%Y-%m-%d')
    predictions = predict_for_date(tomorrow, model_info)
    
    print(f"\n[PREDICT] Predictions for {tomorrow}:")
    for p in predictions:
        print(f"   {p['timeSlot']}: {p['predictedVisitors']} visitors ({p['crowdLevel']})")
