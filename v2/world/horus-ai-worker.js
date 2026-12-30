// runs the small model away from the page, so the 3D scene keeps moving
import { WebWorkerMLCEngineHandler } from './vendor/web-llm.js';
const h = new WebWorkerMLCEngineHandler(); self.onmessage = m => h.onmessage(m);
