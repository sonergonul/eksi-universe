import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Camera, clamp } from "../src/view/camera.js";

function camera(width = 800, height = 600): Camera {
  const cam = new Camera();
  cam.width = width;
  cam.height = height;
  cam.lookAt(1000, 2000, 0.5);
  return cam;
}

const close = (actual: number, expected: number, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≈ ${expected}`);

describe("Camera", () => {
  it("ekran ve dünya dönüşümleri birbirinin tersi", () => {
    const cam = camera();
    close(cam.toWorldX(cam.toScreenX(1234)), 1234);
    close(cam.toWorldY(cam.toScreenY(-56)), -56);
  });

  it("lookAt noktayı ekranın ortasına getirir", () => {
    const cam = camera();
    close(cam.toScreenX(1000), 400);
    close(cam.toScreenY(2000), 300);
  });

  it("zoomAt imlecin altındaki noktayı yerinde tutar", () => {
    const cam = camera();
    const worldX = cam.toWorldX(123);
    const worldY = cam.toWorldY(456);
    cam.zoomAt(123, 456, 2);
    close(cam.toScreenX(worldX), 123);
    close(cam.toScreenY(worldY), 456);
    close(cam.scale, 1);
  });

  it("fit dikdörtgeni boşluk bırakarak sığdırır ve ortalar", () => {
    const cam = camera();
    cam.fit({ x0: 0, y0: 0, x1: 1000, y1: 500 }, 50);
    close(cam.scale, Math.min(700 / 1000, 500 / 500));
    close(cam.centerX, 500);
    close(cam.centerY, 250);
  });

  it("alttan örtülü alanda 'orta' görünür kısmın ortasıdır", () => {
    const cam = camera();
    cam.insetBottom = 200;
    cam.lookAt(1000, 2000, 0.5);
    close(cam.toScreenX(1000), 400);
    close(cam.toScreenY(2000), 200);
    close(cam.centerY, 2000);
  });

  it("örtü değişince harita kaymaz, yalnızca 'orta' yeniden hesaplanır", () => {
    const cam = camera();
    const before = cam.toScreenY(2000);
    cam.insetBottom = 300;
    close(cam.toScreenY(2000), before);
    close(cam.centerY, cam.toWorldY(150));
  });

  it("fit örtünün üstünde kalan alana sığdırır", () => {
    const cam = camera(400, 800);
    cam.insetBottom = 300;
    cam.fit({ x0: 0, y0: 0, x1: 1000, y1: 1000 }, 0);
    close(cam.scale, Math.min(400 / 1000, 500 / 1000));
    // 1000 birim × 0,4 = 400 px; görünür 500 px'in ortasında: 50…450
    close(cam.toScreenY(500), 250);
    close(cam.toScreenY(0), 50);
    close(cam.toScreenY(1000), 450);
  });

  it("uçuş süresi sonunda hedefe varır ve durur", () => {
    const cam = camera();
    cam.flyTo(0, 0, 2, 0, 100);
    assert.equal(cam.update(50), true);
    assert.equal(cam.update(100), true);
    close(cam.centerX, 0, 1e-3);
    close(cam.scale, 2);
    assert.equal(cam.isFlying, false);
    assert.equal(cam.update(150), false);
  });
});

describe("clamp", () => {
  it("değeri aralıkta tutar", () => {
    assert.equal(clamp(5, 0, 3), 3);
    assert.equal(clamp(-1, 0, 3), 0);
    assert.equal(clamp(2, 0, 3), 2);
  });
});
