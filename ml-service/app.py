"""
FastAPI Crowd Prediction Service
Provides REST API for museum crowd level predictions.
"""

import os
from datetime import datetime, timedelta
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

# Import local model module
from model import train_model, predict_for_date, load_model

# Global model reference
model_info = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Train model on startup."""
    global model_info
    print("[ML] Starting ML Crowd Prediction Service...")
    try:
        model_info = load_model()
        if model_info is None:
            model_info = train_model()
    except Exception as e:
        print(f"[WARN] Model initialization error: {e}")
        model_info = train_model()
    yield
    print("[ML] Shutting down ML service")


app = FastAPI(
    title="Museum Crowd Prediction API",
    description="ML-powered crowd level predictions for museum time slots",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    """Health check endpoint."""
    return {
        "service": "Museum Crowd Prediction API",
        "status": "running",
        "model_loaded": model_info is not None,
        "model_info": {
            "data_source": model_info.get('data_source', 'unknown') if model_info else None,
            "samples": model_info.get('samples', 0) if model_info else 0,
            "mae": round(model_info.get('mae', 0), 2) if model_info else None,
            "r2": round(model_info.get('r2', 0), 4) if model_info else None,
            "trained_at": model_info.get('trained_at') if model_info else None,
        }
    }


@app.get("/predict-crowd")
async def predict_crowd(
    date: str = Query(
        default=None,
        description="Date to predict for (YYYY-MM-DD). Defaults to tomorrow."
    )
):
    """
    Predict crowd levels for each time slot on a given date.
    
    Returns predicted visitors and crowd level classification:
    - Low (0-40 visitors)
    - Medium (41-80 visitors)  
    - High (81-120 visitors)
    """
    global model_info
    
    if date is None:
        date = (datetime.now() + timedelta(days=1)).strftime('%Y-%m-%d')
    
    # Validate date format
    try:
        datetime.strptime(date, '%Y-%m-%d')
    except ValueError:
        return {"error": "Invalid date format. Use YYYY-MM-DD"}
    
    predictions = predict_for_date(date, model_info)
    
    # Summary stats
    avg_visitors = sum(p['predictedVisitors'] for p in predictions) / len(predictions)
    peak_slot = max(predictions, key=lambda p: p['predictedVisitors'])
    
    return {
        "date": date,
        "predictions": predictions,
        "summary": {
            "averageVisitors": round(avg_visitors, 1),
            "peakSlot": peak_slot['timeSlot'],
            "peakVisitors": peak_slot['predictedVisitors'],
            "peakCrowdLevel": peak_slot['crowdLevel'],
            "totalExpectedVisitors": sum(p['predictedVisitors'] for p in predictions)
        },
        "modelStatus": "active",
        "source": model_info.get('data_source', 'unknown') if model_info else 'unknown'
    }


@app.post("/train")
async def retrain_model():
    """Manually trigger model retraining from current MongoDB data."""
    global model_info
    try:
        model_info = train_model()
        return {
            "message": "Model retrained successfully",
            "data_source": model_info.get('data_source'),
            "samples": model_info.get('samples'),
            "mae": round(model_info.get('mae', 0), 2),
            "r2": round(model_info.get('r2', 0), 4),
            "trained_at": model_info.get('trained_at')
        }
    except Exception as e:
        return {"error": f"Training failed: {str(e)}"}


@app.get("/predict-crowd/weekly")
async def predict_weekly(
    start_date: str = Query(
        default=None,
        description="Start date (YYYY-MM-DD). Defaults to tomorrow."
    )
):
    """Predict crowd levels for the next 7 days."""
    global model_info
    
    if start_date is None:
        start = datetime.now() + timedelta(days=1)
    else:
        try:
            start = datetime.strptime(start_date, '%Y-%m-%d')
        except ValueError:
            return {"error": "Invalid date format. Use YYYY-MM-DD"}
    
    weekly_predictions = []
    for i in range(7):
        date = (start + timedelta(days=i)).strftime('%Y-%m-%d')
        day_predictions = predict_for_date(date, model_info)
        total = sum(p['predictedVisitors'] for p in day_predictions)
        weekly_predictions.append({
            "date": date,
            "dayOfWeek": (start + timedelta(days=i)).strftime('%A'),
            "totalExpectedVisitors": total,
            "slots": day_predictions
        })
    
    return {
        "startDate": start.strftime('%Y-%m-%d'),
        "endDate": (start + timedelta(days=6)).strftime('%Y-%m-%d'),
        "dailyPredictions": weekly_predictions
    }


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("ML_PORT", 8000))
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=True)
