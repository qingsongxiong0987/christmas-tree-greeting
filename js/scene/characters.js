import { createCharacterCanvas } from "./textures.js";

/**
 * 两个小女孩 + 一个小 Santa 都是 Canvas 2D 画的轻量插画，
 * 贴到 Sprite 上常驻面向镜头，避免手机加载 3D 人物模型。
 */

const GIRL_PALETTES = {
  a: {
    hair: "#46303f",
    hairLight: "#5b3f53",
    coat: "#f2a8c6",
    coatDark: "#dd8cb2",
    trim: "#fff1f6",
    tights: "#f7e4ec",
    boots: "#a4657f",
    skin: "#ffe4d5",
    blush: "#f4909f"
  },
  b: {
    hair: "#3c2c4a",
    hairLight: "#503c60",
    coat: "#c8b2ea",
    coatDark: "#ad92d7",
    trim: "#fdf3ff",
    tights: "#f3e9f7",
    boots: "#8a5e93",
    skin: "#ffe0ce",
    blush: "#ef8f9f"
  }
};

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawSparkle(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    ctx.lineTo(Math.cos(angle) * size, Math.sin(angle) * size);
    const inner = angle + Math.PI / 4;
    ctx.lineTo(Math.cos(inner) * size * 0.28, Math.sin(inner) * size * 0.28);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGirl(ctx, palette, { style }) {
  const cx = 110;

  // 腿与靴子
  ctx.fillStyle = palette.tights;
  roundedRect(ctx, cx - 30, 226, 24, 62, 11);
  ctx.fill();
  roundedRect(ctx, cx + 6, 226, 24, 62, 11);
  ctx.fill();
  ctx.fillStyle = palette.boots;
  roundedRect(ctx, cx - 34, 276, 32, 26, 12);
  ctx.fill();
  roundedRect(ctx, cx + 2, 276, 32, 26, 12);
  ctx.fill();

  // 大衣（A 字裙摆）
  const gradient = ctx.createLinearGradient(0, 128, 0, 246);
  gradient.addColorStop(0, palette.coat);
  gradient.addColorStop(1, palette.coatDark);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(cx - 44, 140);
  ctx.quadraticCurveTo(cx - 52, 132, cx - 42, 126);
  ctx.lineTo(cx + 42, 126);
  ctx.quadraticCurveTo(cx + 52, 132, cx + 44, 140);
  ctx.quadraticCurveTo(cx + 62, 216, cx + 56, 236);
  ctx.quadraticCurveTo(cx, 250, cx - 56, 236);
  ctx.quadraticCurveTo(cx - 62, 216, cx - 44, 140);
  ctx.closePath();
  ctx.fill();

  // 下摆浅色滚边
  ctx.strokeStyle = palette.trim;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 52, 232);
  ctx.quadraticCurveTo(cx, 244, cx + 52, 232);
  ctx.stroke();

  // 手臂 + 手套
  ctx.strokeStyle = palette.coat;
  ctx.lineWidth = 17;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 40, 150);
  ctx.quadraticCurveTo(cx - 62, 180, cx - 58, 204);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 40, 150);
  ctx.quadraticCurveTo(cx + 64, 176, cx + 60, 198);
  ctx.stroke();
  ctx.fillStyle = palette.trim;
  ctx.beginPath();
  ctx.arc(cx - 58, 208, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + 60, 202, 12, 0, Math.PI * 2);
  ctx.fill();

  // 围巾
  ctx.fillStyle = palette.trim;
  roundedRect(ctx, cx - 34, 116, 68, 20, 10);
  ctx.fill();
  roundedRect(ctx, cx + 8, 130, 18, 42, 9);
  ctx.fill();

  // 后发
  ctx.fillStyle = palette.hair;
  ctx.beginPath();
  ctx.ellipse(cx, 88, 56, 58, 0, 0, Math.PI * 2);
  ctx.fill();

  if (style === "buns") {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + side * 52, 56, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.hairLight;
      ctx.beginPath();
      ctx.arc(cx + side * 52 - 4, 50, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.hair;
    }
  } else {
    // 侧马尾
    ctx.beginPath();
    ctx.ellipse(cx + 54, 122, 20, 44, -0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.trim;
    ctx.beginPath();
    ctx.arc(cx + 48, 82, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.hair;
  }

  // 脸
  ctx.fillStyle = palette.skin;
  ctx.beginPath();
  ctx.ellipse(cx, 92, 40, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  // 刘海
  ctx.fillStyle = palette.hair;
  ctx.beginPath();
  ctx.moveTo(cx - 42, 92);
  ctx.quadraticCurveTo(cx - 46, 44, cx, 44);
  ctx.quadraticCurveTo(cx + 46, 44, cx + 42, 92);
  ctx.quadraticCurveTo(cx + 26, 62, cx + 4, 66);
  ctx.quadraticCurveTo(cx - 20, 70, cx - 42, 92);
  ctx.closePath();
  ctx.fill();

  // 腮红
  ctx.fillStyle = "rgba(244,144,159,0.45)";
  ctx.beginPath();
  ctx.ellipse(cx - 24, 108, 9, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + 24, 108, 9, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // 眼睛（弯弯的笑眼）
  ctx.strokeStyle = "#3b2a37";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * 15, 96, 8, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // 微笑
  ctx.strokeStyle = "#c9697d";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(cx, 106, 9, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();

  // 手里的小星星
  drawSparkle(ctx, cx - 60, 190, 13, "#ffe9b0");
}

function drawSanta(ctx) {
  const cx = 80;
  // 靴子
  ctx.fillStyle = "#5c3346";
  roundedRect(ctx, cx - 26, 168, 22, 18, 8);
  ctx.fill();
  roundedRect(ctx, cx + 6, 168, 22, 18, 8);
  ctx.fill();
  // 外套
  ctx.fillStyle = "#c95a72";
  roundedRect(ctx, cx - 30, 104, 60, 66, 18);
  ctx.fill();
  // 腰带
  ctx.fillStyle = "#ffe6b8";
  roundedRect(ctx, cx - 31, 142, 62, 10, 5);
  ctx.fill();
  // 手臂
  ctx.strokeStyle = "#c95a72";
  ctx.lineWidth = 13;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 27, 116);
  ctx.quadraticCurveTo(cx - 42, 134, cx - 36, 146);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 27, 116);
  ctx.quadraticCurveTo(cx + 44, 128, cx + 40, 112);
  ctx.stroke();
  ctx.fillStyle = "#fff6ef";
  ctx.beginPath();
  ctx.arc(cx - 36, 148, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + 41, 108, 8, 0, Math.PI * 2);
  ctx.fill();
  // 脸
  ctx.fillStyle = "#ffe0cd";
  ctx.beginPath();
  ctx.ellipse(cx, 82, 25, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  // 胡子
  ctx.fillStyle = "#fff6ef";
  ctx.beginPath();
  ctx.ellipse(cx, 96, 24, 14, 0, 0, Math.PI);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, 88, 12, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // 眼睛与鼻子
  ctx.fillStyle = "#4a2f3c";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * 9, 76, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#e88a8a";
  ctx.beginPath();
  ctx.arc(cx, 86, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // 帽子
  ctx.fillStyle = "#c95a72";
  ctx.beginPath();
  ctx.moveTo(cx - 26, 66);
  ctx.quadraticCurveTo(cx - 14, 24, cx + 18, 26);
  ctx.quadraticCurveTo(cx + 30, 28, cx + 34, 38);
  ctx.quadraticCurveTo(cx + 22, 44, cx + 26, 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff6ef";
  roundedRect(ctx, cx - 28, 60, 56, 12, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + 34, 34, 8, 0, Math.PI * 2);
  ctx.fill();
}

function buildSprite(THREE, canvas, worldHeight) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set((worldHeight * canvas.width) / canvas.height, worldHeight, 1);
  return sprite;
}

export function createGirlCharacter(THREE, { variant = "a", height = 1.55 } = {}) {
  const palette = GIRL_PALETTES[variant] ?? GIRL_PALETTES.a;
  const { canvas, ctx } = createCharacterCanvas(220, 330);
  drawGirl(ctx, palette, { style: variant === "a" ? "buns" : "ponytail" });
  return buildSprite(THREE, canvas, height);
}

export function createSantaCharacter(THREE, { height = 0.95 } = {}) {
  const { canvas, ctx } = createCharacterCanvas(160, 200);
  drawSanta(ctx);
  return buildSprite(THREE, canvas, height);
}
