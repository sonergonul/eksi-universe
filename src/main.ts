/** Giriş noktası: veriyi yükler ve uygulamayı başlatır. */
import { App } from "./app.js";
import { fetchGraph } from "./data/graph.js";
import { requireElement } from "./ui/dom.js";

const DATA_URL = "data/universe.json";

async function main(): Promise<void> {
  const loading = requireElement("#loading");
  try {
    const graph = await fetchGraph(DATA_URL);
    loading.hidden = true;
    new App(graph).start();
  } catch (error) {
    loading.textContent = `evren yüklenemedi: ${error instanceof Error ? error.message : String(error)}`;
    throw error;
  }
}

void main();
