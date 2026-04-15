from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import cv2
import numpy as np
import base64
import json
import logging
import torch
from PIL import Image
from transformers import OwlViTProcessor, OwlViTForObjectDetection

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load OWL-ViT — open-vocabulary detector, detects anything by text
logger.info("Loading OWL-ViT model...")
processor = OwlViTProcessor.from_pretrained("google/owlvit-base-patch32")
model = OwlViTForObjectDetection.from_pretrained("google/owlvit-base-patch32")
model.eval()
logger.info("OWL-ViT ready")

# Add or remove any food you want detected
FOOD_QUERIES = [
    "onion", "garlic", "tomato", "potato", "carrot", "broccoli",
    "asparagus", "zucchini", "cucumber", "bell pepper", "mushroom",
    "spinach", "cabbage", "lettuce", "celery", "corn", "eggplant",
    "apple", "banana", "orange", "lemon", "mango", "avocado",
    "samosa", "bread", "rice", "pasta", "egg", "cheese",
    "chicken", "meat", "fish", "shrimp",
    "knife", "cutting board", "bowl", "pan",
]

@app.get("/")
def read_root():
    return {"message": "Handcooking Live API is running"}

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    logger.info("WebSocket connection established")

    try:
        while True:
            data = await websocket.receive_text()
            message = json.loads(data)

            if "image" not in message:
                continue

            image_data = message["image"].split(",")[1]
            decoded = base64.b64decode(image_data)
            np_arr = np.frombuffer(decoded, np.uint8)
            frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

            if frame is None:
                continue

            # Convert to PIL RGB
            pil_image = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            h, w = frame.shape[:2]

            inputs = processor(text=FOOD_QUERIES, images=pil_image, return_tensors="pt")

            with torch.no_grad():
                outputs = model(**inputs)

            # Post-process — threshold 0.1 (OWL-ViT scores are low by default)
            target_sizes = torch.tensor([[h, w]])
            results = processor.post_process_object_detection(
                outputs, threshold=0.1, target_sizes=target_sizes
            )[0]

            detections = []
            for score, label_idx, box in zip(
                results["scores"], results["labels"], results["boxes"]
            ):
                label = FOOD_QUERIES[label_idx]
                x1, y1, x2, y2 = box.tolist()
                detections.append({
                    "label": label,
                    "bbox": [x1, y1, x2, y2],
                    "conf": round(float(score), 2),
                })

            if detections:
                logger.info(f"Detected: {[d['label'] for d in detections]}")

            await websocket.send_text(json.dumps({
                "objects": detections,
                "timestamp": message.get("timestamp"),
            }))

    except WebSocketDisconnect:
        logger.info("WebSocket disconnected")
    except Exception as e:
        logger.error(f"Error: {e}")
        await websocket.close()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
