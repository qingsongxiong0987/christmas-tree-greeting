    import * as THREE from "three";
    import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";
    import { EffectComposer } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/EffectComposer.js";
    import { RenderPass } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/RenderPass.js";
    import { UnrealBloomPass } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/UnrealBloomPass.js";
    import { createGirlCharacter, createSantaCharacter } from "./characters.js";
    import { createGlowTexture } from "./textures.js";

    /**
     * 3D 雪夜圣诞树场景：粒子树、飘带、装饰、地面道具、主礼盒与两个小女孩。
     * 与 UI 层解耦，所有交互通过回调或返回的 API 暴露。
     */
    export function createChristmasScene({
      lowPower = false,
      reducedMotion = false,
      onGiftActivate = () => {},
      onMemoryOrnamentActivate = () => {},
      onStarActivate = () => {},
      onAppleActivate = () => {}
    } = {}) {
    let animationStarted = false;
    let elapsed = 0;
    let ambienceTime = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x21142b);
    scene.fog = new THREE.FogExp2(0x26182f, 0.014);

    const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 120);
    camera.position.set(0, 5.5, 15.5);

    // A shader sphere supplies the pink-violet gradient without 2D canvas drawing.
    const background = new THREE.Mesh(
      new THREE.SphereGeometry(80, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: {
          uWarmGlow: { value: 0 },
          uWarmDirection: { value: new THREE.Vector3(0, 0, 1) }
        },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        vertexShader: `
          varying vec3 vWorldDirection;
          void main() {
            vWorldDirection = normalize((modelMatrix * vec4(position, 0.0)).xyz);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uWarmGlow;
          uniform vec3 uWarmDirection;
          varying vec3 vWorldDirection;
          void main() {
            vec3 edge = vec3(0.008, 0.004, 0.016);
            vec3 mid = vec3(0.035, 0.014, 0.042);
            vec3 rose = vec3(0.16, 0.045, 0.085);
            float vertical = smoothstep(-0.15, 0.8, vWorldDirection.y);
            float alignment = max(dot(normalize(vWorldDirection), normalize(uWarmDirection)), 0.0);
            float centerGlow = pow(alignment, 8.0);
            vec3 color = mix(edge, mid, vertical * 0.78);
            color = mix(color, rose, centerGlow * 0.55);
            color += vec3(0.065, 0.025, 0.008) * uWarmGlow * (0.12 + centerGlow * 0.88);
            gl_FragColor = vec4(color, 1.0);
          }
        `
      })
    );
    background.renderOrder = -1000;
    scene.add(background);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance"
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.2 : 1.6));
    renderer.setSize(innerWidth, innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    document.body.appendChild(renderer.domElement);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(innerWidth, innerHeight),
      lowPower ? 0.13 : 0.2,
      0.28,
      0.72
    );
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    controls.target.set(0, 3.2, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.minDistance = 7;
    controls.maxDistance = 23;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.enablePan = false;
    controls.update();

    scene.add(new THREE.HemisphereLight(0xffe6ce, 0x493149, 0.48));
    scene.add(new THREE.AmbientLight(0xa982a5, 0.44));
    const keyLight = new THREE.PointLight(0xff9fca, 12, 18, 2);
    keyLight.position.set(-4, 6, 5);
    scene.add(keyLight);
    const starSceneLight = new THREE.PointLight(0xffd19a, 0, 44, 2);
    scene.add(starSceneLight);

    const TREE_HEIGHT = 6.4;
    const TREE_RADIUS = 3.2;
    const TREE_LAYERS = 6;
    const tree = new THREE.Group();
    scene.add(tree);

    const particleUniforms = {
      uTime: { value: 0 },
      uDpr: { value: renderer.getPixelRatio() },
      uTreeHeight: { value: TREE_HEIGHT },
      uMouse: { value: new THREE.Vector3(1000, 1000, 1000) },
      uMouseActive: { value: 0 }
    };

    const particleVertexShader = `
      uniform float uTime;
      uniform float uDpr;
      uniform float uTreeHeight;
      uniform vec3 uMouse;
      uniform float uMouseActive;
      attribute vec3 aScatter;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpin;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float cycle = min(uTime, 3.0);
        float progress = clamp((cycle - 0.55) / 2.15, 0.0, 1.0);
        float layerOrder = 1.0 - position.y / uTreeHeight;
        float assembly = smoothstep(layerOrder - 0.17, layerOrder + 0.17, progress);
        if (cycle < 0.55) assembly = 0.0;

        vec3 drift = vec3(
          sin(uTime * 0.72 + aPhase) * 0.22,
          cos(uTime * 0.57 + aPhase * 1.7) * 0.18,
          sin(uTime * 0.63 + aPhase * 0.8) * 0.22
        );
        vec3 scattered = aScatter + drift;
        vec3 p = mix(scattered, position, assembly);

        float swirl = sin(progress * 3.14159265) * aSpin * 0.9;
        float cs = cos(swirl);
        float sn = sin(swirl);
        p.xz = mat2(cs, -sn, sn, cs) * p.xz;

        float influence = (1.0 - smoothstep(0.0, 1.15, distance(p, uMouse))) * uMouseActive;
        vec3 away = p - uMouse;
        p += normalize(away + vec3(0.0001)) * influence * 0.11;

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uDpr * (13.0 / max(1.0, -mvPosition.z));

        float twinkle = 0.76 + 0.24 * sin(uTime * 3.0 + aPhase * 9.0);
        vColor = aColor * (1.0 + influence * 0.75);
        vAlpha = assembly * (0.18 + 0.32 * assembly) * twinkle
          * (1.0 + influence * 0.12) * 0.8;
      }
    `;

    const particleFragmentShader = `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float core = 1.0 - smoothstep(0.12, 0.5, radius);
        float glow = exp(-radius * 10.0) * 0.24;
        if (core < 0.015) discard;
        gl_FragColor = vec4(vColor * (1.0 + glow), core * vAlpha);
      }
    `;

    const PARTICLE_COUNT = lowPower ? 9000 : 20000;
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const scatterPositions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);
    const spins = new Float32Array(PARTICLE_COUNT);
    const palette = [
      new THREE.Color(0x71365f),
      new THREE.Color(0xc14f8e),
      new THREE.Color(0xff8fba),
      new THREE.Color(0xffd77b),
      new THREE.Color(0xffeff8)
    ];

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const layer = Math.floor(i / (PARTICLE_COUNT / TREE_LAYERS));
      const layerHeight = TREE_HEIGHT / TREE_LAYERS;
      const tierHeight = Math.min(layerHeight * 1.35, TREE_HEIGHT - layer * layerHeight);
      const localY = 0.02 + Math.random() * (tierHeight - 0.04);
      const y = layer * layerHeight + localY;
      const tierProgress = localY / tierHeight;
      const tierBaseRadius = TREE_RADIUS *
        Math.pow(Math.max(0.008, 1 - layer / TREE_LAYERS), 0.92);
      const tierEnvelope = tierBaseRadius *
        Math.pow(Math.max(0.02, 1 - tierProgress), 0.78) *
        (1 + 0.06 * Math.sin(Math.PI * tierProgress));
      const radialPosition = 0.2 + 0.8 * Math.sqrt(Math.random());
      const radius = tierEnvelope * radialPosition;
      const angle = Math.random() * Math.PI * 2;
      const index = i * 3;

      positions[index] = Math.cos(angle) * radius;
      positions[index + 1] = y;
      positions[index + 2] = Math.sin(angle) * radius;

      const scatterDistance = 0.45 + Math.random() * 2.2;
      const scatterAngle = Math.random() * Math.PI * 2;
      scatterPositions[index] = positions[index] + Math.cos(scatterAngle) * scatterDistance;
      scatterPositions[index + 1] = y + (Math.random() - 0.5) * 1.8;
      scatterPositions[index + 2] = positions[index + 2] + Math.sin(scatterAngle) * scatterDistance;

      const edge = radialPosition > 0.84 || tierProgress < 0.12;
      const roll = Math.random();
      const color = edge
        ? (roll < 0.08 ? palette[4] : roll < 0.23 ? palette[3] : roll < 0.72 ? palette[2] : palette[1])
        : (roll < 0.48 ? palette[0] : roll < 0.8 ? palette[1] : roll < 0.94 ? palette[2] : roll < 0.985 ? palette[3] : palette[4]);
      colors[index] = color.r;
      colors[index + 1] = color.g;
      colors[index + 2] = color.b;

      sizes[i] = 2 * (edge ? 1.4 + Math.random() * 1.6 : 0.9 + Math.random() * 1.4);
      phases[i] = Math.random() * Math.PI * 2;
      spins[i] = (Math.random() - 0.5) * 2;
    }

    const treeGeometry = new THREE.BufferGeometry();
    treeGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    treeGeometry.setAttribute("aScatter", new THREE.BufferAttribute(scatterPositions, 3));
    treeGeometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    treeGeometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    treeGeometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    treeGeometry.setAttribute("aSpin", new THREE.BufferAttribute(spins, 1));

    const treeMaterial = new THREE.ShaderMaterial({
      uniforms: particleUniforms,
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    tree.add(new THREE.Points(treeGeometry, treeMaterial));

    const treeRims = [];
    for (let layer = 0; layer < TREE_LAYERS; layer++) {
      const rimY = layer * (TREE_HEIGHT / TREE_LAYERS) + 0.035;
      const rimRadius = TREE_RADIUS * Math.pow(1 - layer / TREE_LAYERS, 0.92);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(rimRadius, 0.008, 4, 96),
        new THREE.MeshBasicMaterial({
          color: 0xffb8d7,
          transparent: true,
          opacity: 0.12,
          depthWrite: false
        })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = rimY - 0.04;
      rim.userData.baseOpacity = 0.12;
      tree.add(rim);
      treeRims.push(rim);
    }

    // Three flowing satin ribbons spiral around the tree's center axis.
    const ribbonGroup = new THREE.Group();
    tree.add(ribbonGroup);
    const ribbonMaterials = [];
    const ribbonColors = [0xffb9d8, 0xf2a4d0, 0xffe6bd];
    const ribbonTurns = 2.25;
    const ribbonWidthNdc = () =>
      (Math.max(12, Math.min(20, innerHeight * 0.015)) / 3) / Math.max(1, innerHeight);
    const ribbonCenterAt = (t, strand) => {
      const y = 0.08 + t * (TREE_HEIGHT - 0.16);
      const vertical = y / TREE_HEIGHT;
      const coneRadius = TREE_RADIUS * Math.pow(Math.max(0.006, 1 - vertical), 0.9);
      const angle = t * Math.PI * 2 * ribbonTurns + strand * Math.PI * 2 / 3;
      const radius = coneRadius + 0.012;
      return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    };
    for (let strand = 0; strand < 3; strand++) {
      const steps = 640;
      const positions = new Float32Array((steps + 1) * 2 * 3);
      const uvs = new Float32Array((steps + 1) * 2 * 2);
      const sides = new Float32Array((steps + 1) * 2);
      const tangents = new Float32Array((steps + 1) * 2 * 3);
      const indices = [];
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const center = ribbonCenterAt(t, strand);
        const previous = ribbonCenterAt(Math.max(0, t - 1 / steps), strand);
        const next = ribbonCenterAt(Math.min(1, t + 1 / steps), strand);
        const tangent = next.sub(previous).normalize();
        const vertex = step * 2;
        for (let edge = 0; edge < 2; edge++) {
          const index = vertex + edge;
          const positionIndex = index * 3;
          positions.set([center.x, center.y, center.z], positionIndex);
          tangents.set([tangent.x, tangent.y, tangent.z], positionIndex);
          sides[index] = edge === 0 ? -1 : 1;
        }
        const uvIndex = step * 4;
        uvs.set([t, 0, t, 1], uvIndex);
        if (step < steps) {
          const a = step * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }

      const ribbonGeometry = new THREE.BufferGeometry();
      ribbonGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      ribbonGeometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      ribbonGeometry.setAttribute("aSide", new THREE.BufferAttribute(sides, 1));
      ribbonGeometry.setAttribute("aTangent", new THREE.BufferAttribute(tangents, 3));
      ribbonGeometry.setIndex(indices);
      const color = new THREE.Color(ribbonColors[strand]);
      const ribbonMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: color },
          uReveal: { value: 0 },
          uTime: particleUniforms.uTime,
          uPhase: { value: strand * 2.1 },
          uWidthNdc: { value: ribbonWidthNdc() }
        },
        vertexShader: `
          attribute float aSide;
          attribute vec3 aTangent;
          uniform float uWidthNdc;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
            vec4 clipPosition = projectionMatrix * viewPosition;
            vec3 viewTangent = (modelViewMatrix * vec4(aTangent, 0.0)).xyz;
            vec4 clipTangent = projectionMatrix * vec4(viewTangent, 0.0);
            vec2 ndcTangent = (
              clipTangent.xy * clipPosition.w - clipPosition.xy * clipTangent.w
            ) / (clipPosition.w * clipPosition.w);
            vec2 screenNormal = normalize(vec2(-ndcTangent.y, ndcTangent.x));
            clipPosition.xy += screenNormal * aSide * uWidthNdc * clipPosition.w;
            gl_Position = clipPosition;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uReveal;
          uniform float uTime;
          uniform float uPhase;
          varying vec2 vUv;
          void main() {
            float reveal = 1.0 - smoothstep(uReveal - 0.035, uReveal + 0.015, vUv.x);
            float satin = pow(1.0 - abs(vUv.y - 0.5) * 2.0, 5.0);
            float shimmer = 0.92 + 0.08 * sin(uTime * 2.2 - vUv.x * 26.0 + uPhase);
            vec3 color = mix(uColor, vec3(1.0), satin * 0.52);
            gl_FragColor = vec4(color, (0.34 + satin * 0.26) * reveal * shimmer);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      ribbonMaterials.push(ribbonMaterial);
      ribbonGroup.add(new THREE.Mesh(ribbonGeometry, ribbonMaterial));
    }

    // A beveled four-point star, built entirely from geometry.
    const starShape = new THREE.Shape();
    const starPoint = (angle, radius) => new THREE.Vector2(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius
    );
    const starTips = Array.from({ length: 4 }, (_, index) =>
      starPoint(Math.PI / 2 - index * Math.PI / 2, 0.46)
    );
    starShape.moveTo(starTips[0].x, starTips[0].y);
    for (let i = 0; i < 4; i++) {
      const currentAngle = Math.PI / 2 - i * Math.PI / 2;
      const valley = starPoint(currentAngle - Math.PI / 4, 0.195);
      const nextTip = starTips[(i + 1) % 4];
      starShape.quadraticCurveTo(valley.x, valley.y, nextTip.x, nextTip.y);
    }
    starShape.closePath();
    const star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(starShape, {
        depth: 0.19,
        bevelEnabled: true,
        bevelSegments: 6,
        steps: 1,
        bevelSize: 0.032,
        bevelThickness: 0.052
      }),
      new THREE.MeshStandardMaterial({
        color: 0xffd36f,
        emissive: 0xffa928,
        emissiveIntensity: 0.75,
        metalness: 0.28,
        roughness: 0.25
      })
    );
    star.position.set(0, TREE_HEIGHT + 0.48, 0);
    star.scale.setScalar(0);
    tree.add(star);

    const starAuraMaterial = new THREE.ShaderMaterial({
      uniforms: { uGlow: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uGlow;
        varying vec2 vUv;
        void main() {
          float radius = length((vUv - 0.5) * 2.0);
          float halo = exp(-radius * radius * 3.6) * (1.0 - smoothstep(0.72, 1.0, radius));
          gl_FragColor = vec4(1.0, 0.68, 0.38, halo * uGlow * 0.38);
        }
      `
    });
    const starAura = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 4.8), starAuraMaterial);
    starAura.renderOrder = 2;
    scene.add(starAura);
    star.renderOrder = 3;

    const starLight = new THREE.PointLight(0xffc965, 0, 5, 2);
    starLight.position.set(0, TREE_HEIGHT + 0.6, 0.2);
    tree.add(starLight);
    starSceneLight.position.set(0, TREE_HEIGHT + 0.6, 0.2);

    const starFill = new THREE.SpotLight(0xffc99c, 0, 15, Math.PI / 3, 0.72, 1.4);
    starFill.position.set(0, TREE_HEIGHT + 0.4, 0.1);
    starFill.target.position.set(0, 0.1, 0);
    tree.add(starFill, starFill.target);
    const starLitPropUniforms = {
      lightPositionView: { value: new THREE.Vector3() },
      lightDirectionView: { value: new THREE.Vector3(0, -1, 0) },
      lightRange: { value: starFill.distance },
      innerConeCos: { value: Math.cos(starFill.angle * (1 - starFill.penumbra)) },
      outerConeCos: { value: Math.cos(starFill.angle) },
      strength: { value: 2.0 }
    };

    const starBeam = new THREE.Mesh(
      new THREE.ConeGeometry(3.7, TREE_HEIGHT - 0.12, 36, 1, true),
      new THREE.ShaderMaterial({
        uniforms: { uReveal: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying float vHeight;
          void main() {
            vHeight = uv.y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uReveal;
          varying float vHeight;
          void main() {
            float warmFalloff = 0.018 + 0.052 * pow(vHeight, 2.2);
            gl_FragColor = vec4(1.0, 0.57, 0.3, warmFalloff * uReveal);
          }
        `
      })
    );
    starBeam.position.y = TREE_HEIGHT * 0.5;
    tree.add(starBeam);

    // Pink baubles, small bows and wreaths pop in as the particle canopy forms.
    const treeDecorations = new THREE.Group();
    tree.add(treeDecorations);
    const decorationPalette = [0xff79ad, 0xc995f2, 0xffd77b, 0xffeff8, 0xe9a3c8];
    const decorationStages = [];
    const propStages = [];

    function createDecorationStages(parent, stages) {
      for (let order = 0; order < 6; order++) {
        const group = new THREE.Group();
        group.scale.setScalar(0);
        group.userData.revealOrder = order;
        parent.add(group);
        stages.push(group);
      }
    }

    createDecorationStages(treeDecorations, decorationStages);

    function addDecorSphere(parent, radius, color, position, emissive = 0.12) {
      const material = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: emissive * 0.65,
        metalness: 0.18,
        roughness: 0.28
      });
      const object = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), material);
      object.position.copy(position);
      parent.add(object);
      return object;
    }

    const baubleGeometry = new THREE.SphereGeometry(1, 20, 16);
    const baubleCapGeometry = new THREE.CylinderGeometry(0.19, 0.24, 0.18, 10);
    const baubleLoopGeometry = new THREE.TorusGeometry(0.15, 0.045, 6, 12);
    const baubleGold = new THREE.MeshStandardMaterial({
      color: 0xffd88a,
      metalness: 0.72,
      roughness: 0.24,
      emissive: 0x6a3b15,
      emissiveIntensity: 0.16
    });
    const baubleMaterials = new Map();

    function addBauble(parent, radius, color, position) {
      const ornament = new THREE.Group();
      ornament.position.copy(position);
      let material = baubleMaterials.get(color);
      if (!material) {
        material = new THREE.MeshPhysicalMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.82,
          metalness: 0.16,
          roughness: 0.14,
          clearcoat: 0.9,
          clearcoatRoughness: 0.12
        });
        baubleMaterials.set(color, material);
      }
      const sphere = new THREE.Mesh(baubleGeometry, material);
      sphere.scale.setScalar(radius);
      ornament.add(sphere);

      const cap = new THREE.Mesh(baubleCapGeometry, baubleGold);
      cap.scale.set(radius, radius, radius);
      cap.position.y = radius * 0.88;
      ornament.add(cap);
      const loop = new THREE.Mesh(baubleLoopGeometry, baubleGold);
      loop.scale.setScalar(radius * 0.72);
      loop.position.y = radius * 1.03;
      ornament.add(loop);
      parent.add(ornament);
    }

    function canopyRadiusAt(y) {
      const layerHeight = TREE_HEIGHT / TREE_LAYERS;
      const layer = Math.min(TREE_LAYERS - 1, Math.floor(y / layerHeight));
      const tierHeight = Math.min(layerHeight * 1.35, TREE_HEIGHT - layer * layerHeight);
      const tierProgress = THREE.MathUtils.clamp((y - layer * layerHeight) / tierHeight, 0, 1);
      const tierBaseRadius = TREE_RADIUS *
        Math.pow(Math.max(0.008, 1 - layer / TREE_LAYERS), 0.92);
      return tierBaseRadius *
        Math.pow(Math.max(0.02, 1 - tierProgress), 0.78) *
        (1 + 0.06 * Math.sin(Math.PI * tierProgress));
    }

    for (let row = 0; row < 5; row++) {
      const y = 0.65 + row * 1.28;
      const canopyRadius = canopyRadiusAt(y);
      const count = 7 + row;
      const stage = decorationStages[4 - row];
      for (let i = 0; i < count; i++) {
        const angle = i * Math.PI * 2 / count + row * 0.37;
        const radius = canopyRadius * (0.9 + Math.random() * 0.08);
        const color = decorationPalette[(i + row * 2) % decorationPalette.length];
        addBauble(
          stage,
          0.07 + Math.random() * 0.055,
          color,
          new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
        );
      }
    }

    const bowMaterial = new THREE.MeshStandardMaterial({
      color: 0xffb6d5,
      emissive: 0x7d315a,
      emissiveIntensity: 0.22,
      roughness: 0.38
    });
    const bowLoopGeometry = new THREE.SphereGeometry(0.14, 12, 10);
    const bowKnotGeometry = new THREE.SphereGeometry(0.075, 12, 10);
    const bowGemMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffe6a8,
      emissive: 0xb86b4a,
      emissiveIntensity: 0.22,
      metalness: 0.42,
      roughness: 0.2,
      clearcoat: 0.8
    });
    for (let row = 0; row < 4; row++) {
      const y = 1.25 + row * 1.48;
      const radius = canopyRadiusAt(y) * 0.88;
      const angle = -Math.PI * 0.5 + row * 1.7;
      const bow = new THREE.Group();
      const stage = decorationStages[3 - row];
      bow.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      bow.rotation.y = -angle;
      for (const side of [-1, 1]) {
        const loop = new THREE.Mesh(bowLoopGeometry, bowMaterial);
        loop.position.x = side * 0.11;
        loop.scale.set(1.05, 0.62, 0.38);
        bow.add(loop);
      }
      bow.add(new THREE.Mesh(bowKnotGeometry, bowMaterial));
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), bowGemMaterial);
      gem.position.z = 0.065;
      bow.add(gem);
      const tailMaterial = bowMaterial;
      for (const side of [-1, 1]) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.23, 0.035), tailMaterial);
        tail.position.set(side * 0.065, -0.15, 0);
        tail.rotation.z = side * -0.2;
        bow.add(tail);
      }
      stage.add(bow);
    }

    const wreathMaterial = new THREE.MeshStandardMaterial({
      color: 0x78a983,
      emissive: 0x34563b,
      emissiveIntensity: 0.42,
      roughness: 0.52
    });
    const wreathLeafGeometry = new THREE.SphereGeometry(1, 8, 6);
    const wreathLeafMaterial = new THREE.MeshStandardMaterial({
      color: 0x83b88b,
      roughness: 0.46
    });
    for (let i = 0; i < 3; i++) {
      const y = 1.65 + i * 1.85;
      const radius = canopyRadiusAt(y) * 0.55;
      const angle = -Math.PI * 0.5 + i * 1.3;
      const wreath = new THREE.Group();
      const stage = decorationStages[2 - i];
      wreath.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 28), wreathMaterial);
      wreath.add(ring);
      for (let leaf = 0; leaf < 10; leaf++) {
        const a = leaf * Math.PI * 2 / 10;
        const leafMesh = new THREE.Mesh(wreathLeafGeometry, wreathLeafMaterial);
        leafMesh.position.set(Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0);
        leafMesh.rotation.z = a + Math.PI / 2;
        leafMesh.scale.set(0.05, 0.105, 0.035);
        wreath.add(leafMesh);
      }
      for (let berry = 0; berry < 5; berry++) {
        const a = berry * Math.PI * 2 / 5;
        addDecorSphere(
          wreath,
          0.045,
          berry % 2 ? 0xffd77b : 0xff6d9d,
          new THREE.Vector3(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.025),
          0.2
        );
      }
      stage.add(wreath);
    }

    // Hand-built gifts, a snow friend and two tiny reindeer restore the scene props.
    const sceneDecorations = new THREE.Group();
    scene.add(sceneDecorations);
    createDecorationStages(sceneDecorations, propStages);
    const propRingRadius = 3.18;
    const propRingPoint = slot => {
      const angle = slot * Math.PI * 2 / 11;
      return {
        angle,
        x: Math.sin(angle) * propRingRadius,
        z: Math.cos(angle) * propRingRadius
      };
    };

    function addGift(x, z, size, color, rotation) {
      const gift = new THREE.Group();
      gift.position.set(x, size * 0.5 + 0.04, z);
      gift.rotation.y = rotation;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(size, size, size),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.16,
          roughness: 0.28,
          metalness: 0.08
        })
      );
      gift.add(box);
      const ribbonMaterial = new THREE.MeshStandardMaterial({
        color: 0xffe4a6,
        emissive: 0x7c4c48,
        emissiveIntensity: 0.16,
        roughness: 0.34
      });
      const band = new THREE.Mesh(new THREE.BoxGeometry(size * 0.17, size * 1.015, size * 1.015), ribbonMaterial);
      const crossBand = new THREE.Mesh(new THREE.BoxGeometry(size * 1.015, size * 1.015, size * 0.17), ribbonMaterial);
      gift.add(band, crossBand);
      for (const side of [-1, 1]) {
        const loop = new THREE.Mesh(
          new THREE.TorusGeometry(size * 0.13, size * 0.028, 6, 16),
          ribbonMaterial
        );
        loop.position.set(side * size * 0.12, size * 0.57, 0);
        loop.rotation.y = side * 0.25;
        gift.add(loop);
      }
      const knot = new THREE.Mesh(
        new THREE.SphereGeometry(size * 0.07, 10, 8),
        ribbonMaterial
      );
      knot.position.y = size * 0.57;
      gift.add(knot);

      const tag = new THREE.Mesh(
        new THREE.BoxGeometry(size * 0.22, size * 0.16, size * 0.025),
        new THREE.MeshStandardMaterial({
          color: 0xfff0d4,
          roughness: 0.5,
          metalness: 0.12
        })
      );
      tag.position.set(-size * 0.32, size * 0.25, size * 0.51);
      tag.rotation.z = -0.22;
      gift.add(tag);
      const tagSeal = new THREE.Mesh(
        new THREE.SphereGeometry(size * 0.025, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xe9a35f, metalness: 0.45, roughness: 0.28 })
      );
      tagSeal.position.set(tag.position.x, tag.position.y, tag.position.z + size * 0.02);
      gift.add(tagSeal);
      propStages[5].add(gift);
    }

    // 主礼盒单独构建（可点击打开），其余保持原静态礼物。
    for (const [slot, size, color] of [
      [3, 0.54, 0xc3a0ec],
      [5, 0.68, 0xffd48c],
      [7, 0.48, 0xf3b5d5]
    ]) {
      const position = propRingPoint(slot);
      addGift(position.x, position.z, size, color, position.angle);
    }

    function addSegment(parent, start, end, radius, material) {
      const direction = new THREE.Vector3().subVectors(end, start);
      const segment = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.72, radius, direction.length(), 8),
        material
      );
      segment.position.copy(start).add(end).multiplyScalar(0.5);
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      parent.add(segment);
      return segment;
    }

    function addReindeer(slot) {
      const position = propRingPoint(slot);
      const deer = new THREE.Group();
      deer.position.set(position.x, 0.08, position.z);
      deer.scale.setScalar(0.74);
      deer.rotation.y = position.angle + Math.PI / 2;
      const coat = new THREE.MeshStandardMaterial({
        color: 0xffe9f1,
        emissive: 0x572a49,
        emissiveIntensity: 0.32,
        roughness: 0.42
      });
      const antler = new THREE.MeshStandardMaterial({ color: 0xffd18a, metalness: 0.25, roughness: 0.38 });
      const innerEar = new THREE.MeshStandardMaterial({
        color: 0xf3a4bb,
        emissive: 0x502333,
        emissiveIntensity: 0.16,
        roughness: 0.46
      });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 12), coat);
      body.position.set(0, 0.78, 0);
      body.scale.set(1.35, 0.72, 0.72);
      deer.add(body);
      const faceGlow = new THREE.PointLight(0xffbd83, 0.28, 1.15, 2);
      faceGlow.position.set(0.82, 1.24, 0.02);
      deer.add(faceGlow);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), coat);
      head.position.set(0.38, 1.22, 0.02);
      deer.add(head);
      addSegment(deer, new THREE.Vector3(0.18, 0.88, 0), new THREE.Vector3(0.34, 1.18, 0), 0.12, coat);
      addDecorSphere(deer, 0.075, 0xff7c9f, new THREE.Vector3(0.56, 1.17, 0.15), 0.2);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), coat);
        ear.position.set(0.28, 1.4, side * 0.15);
        ear.scale.set(0.56, 1.35, 0.48);
        ear.rotation.z = -0.28;
        deer.add(ear);
        const earCenter = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), innerEar);
        earCenter.position.set(0.31, 1.4, side * 0.205);
        earCenter.scale.set(0.5, 1.2, 0.4);
        deer.add(earCenter);
      }
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.15, 0.045, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0xc9749b, metalness: 0.12, roughness: 0.38 })
      );
      collar.position.set(0.23, 1.03, 0);
      collar.rotation.x = Math.PI / 2;
      deer.add(collar);
      addDecorSphere(deer, 0.055, 0xffd176, new THREE.Vector3(0.25, 0.91, 0.17), 0.24);
      const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x482337 });
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), eyeMaterial);
      eye.position.set(0.43, 1.27, 0.205);
      deer.add(eye);
      for (const legX of [-0.2, 0.22]) {
        for (const side of [-1, 1]) {
          addSegment(
            deer,
            new THREE.Vector3(legX, 0.62, side * 0.16),
            new THREE.Vector3(legX + (legX > 0 ? -0.06 : 0.08), 0.12, side * 0.18),
            0.07,
            coat
          );
          const hoof = new THREE.Mesh(
            new THREE.SphereGeometry(0.075, 8, 6),
            new THREE.MeshStandardMaterial({ color: 0x795260, roughness: 0.58 })
          );
          hoof.position.set(legX + (legX > 0 ? -0.06 : 0.08), 0.11, side * 0.18);
          hoof.scale.set(0.85, 0.5, 0.75);
          deer.add(hoof);
        }
      }
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), coat);
      tail.position.set(-0.49, 0.96, 0);
      tail.scale.set(0.72, 0.78, 0.72);
      deer.add(tail);
      for (const side of [-1, 1]) {
        addSegment(deer, new THREE.Vector3(0.3, 1.38, side * 0.1), new THREE.Vector3(0.3, 1.7, side * 0.13), 0.035, antler);
        addSegment(deer, new THREE.Vector3(0.3, 1.55, side * 0.12), new THREE.Vector3(0.14, 1.68, side * 0.17), 0.026, antler);
        addSegment(deer, new THREE.Vector3(0.3, 1.58, side * 0.12), new THREE.Vector3(0.47, 1.73, side * 0.17), 0.026, antler);
      }
      propStages[5].add(deer);
    }

    addReindeer(4);
    addReindeer(9);

    const snowman = new THREE.Group();
    const snowmanPosition = propRingPoint(0);
    snowman.position.set(snowmanPosition.x, 0.03, snowmanPosition.z);
    snowman.rotation.y = snowmanPosition.angle;
    const snowMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff2f8,
      emissive: 0x604060,
      emissiveIntensity: 0.28,
      roughness: 0.5
    });
    const bottomSnow = new THREE.Mesh(new THREE.SphereGeometry(0.47, 18, 14), snowMaterial);
    bottomSnow.position.y = 0.49;
    snowman.add(bottomSnow);
    const snowmanRearGlow = new THREE.PointLight(0xffc28a, 1.05, 2.6, 2);
    snowmanRearGlow.position.set(0, 0.9, -0.52);
    snowman.add(snowmanRearGlow);
    const topSnow = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12), snowMaterial);
    topSnow.position.y = 1.16;
    snowman.add(topSnow);
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.09, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0xf08ab6, roughness: 0.42 })
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.91;
    snowman.add(scarf);
    const scarfTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.34, 0.075),
      new THREE.MeshStandardMaterial({ color: 0xf08ab6, roughness: 0.42 })
    );
    scarfTail.position.set(0.22, 0.7, 0.36);
    scarfTail.rotation.z = -0.18;
    snowman.add(scarfTail);
    const hat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.24, 0.32, 12),
      new THREE.MeshStandardMaterial({ color: 0x86517f, roughness: 0.36 })
    );
    hat.position.y = 1.53;
    snowman.add(hat);
    const hatBrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.055, 20),
      new THREE.MeshStandardMaterial({ color: 0xb376a2, roughness: 0.34 })
    );
    hatBrim.position.y = 1.38;
    snowman.add(hatBrim);
    addDecorSphere(snowman, 0.105, 0xffe6f0, new THREE.Vector3(0, 1.73, 0), 0.16);
    for (const x of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38283e }));
      eye.position.set(x, 1.22, 0.29);
      snowman.add(eye);
      addDecorSphere(snowman, 0.055, 0xffafc7, new THREE.Vector3(x * 1.9, 1.08, 0.285), 0.12);
    }
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.07, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0xffa14c, roughness: 0.48 })
    );
    nose.position.set(0, 1.1, 0.35);
    nose.rotation.x = Math.PI / 2;
    snowman.add(nose);
    for (let i = 0; i < 3; i++) {
      addDecorSphere(snowman, 0.045, 0x795171, new THREE.Vector3(0, 0.36 + i * 0.18, 0.43), 0.08);
    }
    const twigMaterial = new THREE.MeshStandardMaterial({ color: 0x8c644d, roughness: 0.7 });
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(side * 0.35, 0.78, 0);
      const hand = new THREE.Vector3(side * 0.78, 1.02, 0);
      addSegment(snowman, shoulder, hand, 0.055, twigMaterial);
      addSegment(
        snowman,
        hand,
        new THREE.Vector3(side * 0.92, 1.23, 0),
        0.035,
        twigMaterial
      );
      addSegment(
        snowman,
        hand,
        new THREE.Vector3(side * 1.02, 0.98, 0),
        0.03,
        twigMaterial
      );
      addDecorSphere(snowman, 0.09, 0xf08ab6, new THREE.Vector3(side * 0.38, 0.88, 0.02), 0.14);
    }
    propStages[5].add(snowman);

    function addCandyCane(x, z, rotation) {
      const candyCane = new THREE.Group();
      candyCane.position.set(x, 0.04, z);
      candyCane.rotation.y = rotation;
      const canePath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.48, 0),
        new THREE.Vector3(0.015, 0.68, 0),
        new THREE.Vector3(0.09, 0.78, 0),
        new THREE.Vector3(0.21, 0.76, 0),
        new THREE.Vector3(0.26, 0.66, 0)
      ]);
      const cane = new THREE.Mesh(
        new THREE.TubeGeometry(canePath, 32, 0.052, 10, false),
        new THREE.MeshStandardMaterial({
          color: 0xfff3f5,
          roughness: 0.3,
          metalness: 0.06
        })
      );
      candyCane.add(cane);

      const stripeMaterial = new THREE.MeshStandardMaterial({
        color: 0xe65f8e,
        emissive: 0x5a1832,
        emissiveIntensity: 0.16,
        roughness: 0.34
      });
      for (let stripe = 0; stripe < 5; stripe++) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(0.05, 0.012, 6, 12),
          stripeMaterial
        );
        band.rotation.x = Math.PI / 2;
        band.position.y = 0.08 + stripe * 0.105;
        candyCane.add(band);
      }

      const bowMaterial = new THREE.MeshStandardMaterial({
        color: 0xffb3d0,
        roughness: 0.35,
        metalness: 0.08
      });
      for (const side of [-1, 1]) {
        const loop = new THREE.Mesh(
          new THREE.SphereGeometry(0.065, 10, 8),
          bowMaterial
        );
        loop.position.set(side * 0.085, 0.79, 0.015);
        loop.scale.set(1, 0.62, 0.42);
        candyCane.add(loop);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), bowMaterial);
      knot.position.set(0, 0.79, 0.045);
      candyCane.add(knot);
      propStages[5].add(candyCane);
    }

    for (const slot of [2, 8]) {
      const position = propRingPoint(slot);
      addCandyCane(position.x, position.z, position.angle);
    }

    function addLantern(x, z) {
      const lantern = new THREE.Group();
      lantern.position.set(x, 0.04, z);
      const brass = new THREE.MeshStandardMaterial({
        color: 0xdba95d,
        metalness: 0.62,
        roughness: 0.3
      });
      const glass = new THREE.MeshStandardMaterial({
        color: 0xffd98e,
        emissive: 0xe58b36,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.42,
        roughness: 0.2,
        depthWrite: false
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.055, 12), brass);
      base.position.y = 0.03;
      lantern.add(base);
      const glassBody = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.2, 12), glass);
      glassBody.position.y = 0.16;
      lantern.add(glassBody);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.055, 12), brass);
      cap.position.y = 0.275;
      lantern.add(cap);
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.052, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe7a3, toneMapped: false })
      );
      core.position.y = 0.16;
      lantern.add(core);
      for (let bar = 0; bar < 4; bar++) {
        const angle = bar * Math.PI / 2 + Math.PI / 4;
        const support = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6),
          brass
        );
        support.position.set(Math.cos(angle) * 0.105, 0.16, Math.sin(angle) * 0.105);
        lantern.add(support);
      }
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 6, 14), brass);
      handle.position.y = 0.33;
      lantern.add(handle);
      const glow = new THREE.PointLight(0xffc66d, 0.42, 1.8, 2);
      glow.position.y = 0.17;
      lantern.add(glow);
      propStages[5].add(lantern);
    }

    for (const slot of [6, 10]) {
      const position = propRingPoint(slot);
      addLantern(position.x, position.z);
    }

    const globeShellMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xfff4fb,
      transparent: true,
      opacity: 0.28,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 0.9,
      depthWrite: false
    });
    const globeTreeMaterial = new THREE.MeshStandardMaterial({
      color: 0x6da87b,
      roughness: 0.48
    });
    const globeSnowMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff7fc,
      emissive: 0x4c3047,
      emissiveIntensity: 0.12,
      roughness: 0.36
    });
    const globeStarMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd57b,
      emissive: 0xc47b28,
      emissiveIntensity: 0.45,
      metalness: 0.4,
      roughness: 0.28
    });
    const globeBaseMaterials = [
      0xe59cbd,
      0xb69ad8,
      0xe4b765
    ].map(color => new THREE.MeshStandardMaterial({
      color,
      metalness: 0.32,
      roughness: 0.34
    }));
    for (let globeIndex = 0; globeIndex < 6; globeIndex++) {
      const angle = (globeIndex + 0.5) * Math.PI * 2 / 6;
      const globe = new THREE.Group();
      globe.position.set(Math.sin(angle) * 3.45, 0.035, Math.cos(angle) * 3.45);
      globe.rotation.y = angle;

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.22, 0.09, 16),
        globeBaseMaterials[globeIndex % globeBaseMaterials.length]
      );
      base.position.y = 0.045;
      globe.add(base);
      const baseTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.19, 0.014, 6, 20),
        globeStarMaterial
      );
      baseTrim.rotation.x = Math.PI / 2;
      baseTrim.position.y = 0.095;
      globe.add(baseTrim);

      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), globeShellMaterial);
      glass.position.y = 0.23;
      globe.add(glass);
      const miniTrunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.025, 0.09, 7),
        new THREE.MeshStandardMaterial({ color: 0x8c644d, roughness: 0.7 })
      );
      miniTrunk.position.y = 0.15;
      globe.add(miniTrunk);
      const miniTree = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.19, 8), globeTreeMaterial);
      miniTree.position.y = 0.27;
      globe.add(miniTree);
      for (let snowDot = 0; snowDot < 4; snowDot++) {
        const dotAngle = snowDot * Math.PI / 2 + globeIndex * 0.35;
        const snowDotMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.018, 7, 6),
          globeSnowMaterial
        );
        snowDotMesh.position.set(
          Math.cos(dotAngle) * 0.12,
          0.18 + (snowDot % 2) * 0.09,
          Math.sin(dotAngle) * 0.12
        );
        globe.add(snowDotMesh);
      }
      const globeStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.034, 0), globeStarMaterial);
      globeStar.position.y = 0.39;
      globe.add(globeStar);
      propStages[5].add(globe);
    }

    const baseGarland = new THREE.Group();
    const garlandRadius = 3.62;
    const garlandPoints = Array.from({ length: 48 }, (_, index) => {
      const angle = index * Math.PI * 2 / 48;
      return new THREE.Vector3(
        Math.sin(angle) * garlandRadius,
        0.12 + Math.sin(angle * 11) * 0.018,
        Math.cos(angle) * garlandRadius
      );
    });
    const garlandWire = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(garlandPoints, true), 144, 0.012, 6, true),
      new THREE.MeshStandardMaterial({
        color: 0xd7ae72,
        metalness: 0.58,
        roughness: 0.36
      })
    );
    baseGarland.add(garlandWire);
    const baseBulbs = [];
    const bulbColors = [0xff91b7, 0xffd474, 0xd4b2ff, 0xfff0c4];
    for (let bulbIndex = 0; bulbIndex < 22; bulbIndex++) {
      const angle = bulbIndex * Math.PI * 2 / 22;
      const bulbColor = bulbColors[bulbIndex % bulbColors.length];
      const bulbMaterial = new THREE.MeshStandardMaterial({
        color: bulbColor,
        emissive: bulbColor,
        emissiveIntensity: 0.58,
        roughness: 0.24,
        metalness: 0.08
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), bulbMaterial);
      bulb.position.set(
        Math.sin(angle) * garlandRadius,
        0.18 + Math.sin(angle * 11) * 0.018,
        Math.cos(angle) * garlandRadius
      );
      baseGarland.add(bulb);
      baseBulbs.push({
        material: bulbMaterial,
        phase: bulbIndex * Math.PI / 5,
        baseIntensity: 0.58
      });
    }
    propStages[5].add(baseGarland);

    const gingerbreadBodyMaterials = [0xb96d72, 0x9d738c, 0xc98b58, 0x8d7a9d].map(color =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.68
      })
    );
    const gingerbreadRoofMaterial = new THREE.MeshStandardMaterial({
      color: 0x704664,
      roughness: 0.62
    });
    const gingerbreadTrimMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe6c6,
      roughness: 0.52
    });
    const gingerbreadWindowMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd77e,
      emissive: 0xffa93b,
      emissiveIntensity: 1.25,
      roughness: 0.3
    });
    const gingerbreadBaseMaterial = new THREE.MeshStandardMaterial({
      color: 0xf7e8ef,
      roughness: 0.88
    });
    for (let houseIndex = 0; houseIndex < 4; houseIndex++) {
      const angle = (houseIndex + 0.5) * Math.PI / 2;
      const house = new THREE.Group();
      house.position.set(Math.sin(angle) * 3.78, 0.025, Math.cos(angle) * 3.78);
      house.rotation.y = angle;

      const snowBase = new THREE.Mesh(
        new THREE.SphereGeometry(1, 12, 8),
        gingerbreadBaseMaterial
      );
      snowBase.position.y = 0.075;
      snowBase.scale.set(0.42, 0.095, 0.34);
      house.add(snowBase);

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.36, 0.4),
        gingerbreadBodyMaterials[houseIndex]
      );
      body.position.y = 0.27;
      house.add(body);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.36, 0.3, 4),
        gingerbreadRoofMaterial
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 0.59;
      house.add(roof);

      const roofSnow = new THREE.Mesh(
        new THREE.SphereGeometry(1, 12, 8),
        gingerbreadTrimMaterial
      );
      roofSnow.position.set(0, 0.66, 0);
      roofSnow.scale.set(0.24, 0.045, 0.23);
      house.add(roofSnow);

      const door = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.22, 0.025),
        gingerbreadRoofMaterial
      );
      door.position.set(0, 0.12, 0.21);
      house.add(door);
      const doorKnob = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 8, 6),
        globeStarMaterial
      );
      doorKnob.position.set(0.032, 0.12, 0.23);
      house.add(doorKnob);

      for (const side of [-1, 1]) {
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(0.115, 0.12, 0.028),
          gingerbreadTrimMaterial
        );
        frame.position.set(side * 0.13, 0.31, 0.21);
        house.add(frame);
        const window = new THREE.Mesh(
          new THREE.BoxGeometry(0.075, 0.082, 0.018),
          gingerbreadWindowMaterial
        );
        window.position.set(side * 0.13, 0.31, 0.23);
        house.add(window);
      }

      const chimney = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.055, 0.17, 8),
        gingerbreadRoofMaterial
      );
      chimney.position.set(0.16, 0.61, -0.06);
      house.add(chimney);
      const chimneySnow = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 8, 6),
        gingerbreadTrimMaterial
      );
      chimneySnow.position.set(0.16, 0.7, -0.06);
      chimneySnow.scale.set(1, 0.35, 1);
      house.add(chimneySnow);
      const houseGlow = new THREE.PointLight(0xffc879, 0.3, 1.15, 2);
      houseGlow.position.set(0, 0.34, 0.28);
      house.add(houseGlow);
      propStages[5].add(house);
    }

    function addStarFillToPropMaterial(material) {
      if (!material.isMeshStandardMaterial) return material;

      const litMaterial = material.clone();
      const previousOnBeforeCompile = litMaterial.onBeforeCompile;
      const previousProgramKey = litMaterial.customProgramCacheKey();
      litMaterial.onBeforeCompile = (shader, rendererInstance) => {
        previousOnBeforeCompile.call(litMaterial, shader, rendererInstance);
        shader.uniforms.uStarFillPositionView = starLitPropUniforms.lightPositionView;
        shader.uniforms.uStarFillDirectionView = starLitPropUniforms.lightDirectionView;
        shader.uniforms.uStarFillRange = starLitPropUniforms.lightRange;
        shader.uniforms.uStarFillInnerCos = starLitPropUniforms.innerConeCos;
        shader.uniforms.uStarFillOuterCos = starLitPropUniforms.outerConeCos;
        shader.uniforms.uStarFillStrength = starLitPropUniforms.strength;
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
            varying vec3 vStarLitPropViewPosition;
            varying vec3 vStarLitPropViewNormal;`
          )
          .replace(
            "#include <beginnormal_vertex>",
            `#include <beginnormal_vertex>
            vStarLitPropViewNormal = normalize(normalMatrix * objectNormal);`
          )
          .replace(
            "#include <project_vertex>",
            `#include <project_vertex>
            vStarLitPropViewPosition = mvPosition.xyz;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            `#include <common>
            uniform vec3 uStarFillPositionView;
            uniform vec3 uStarFillDirectionView;
            uniform float uStarFillRange;
            uniform float uStarFillInnerCos;
            uniform float uStarFillOuterCos;
            uniform float uStarFillStrength;
            varying vec3 vStarLitPropViewPosition;
            varying vec3 vStarLitPropViewNormal;`
          )
          .replace(
            "#include <output_fragment>",
            `vec3 starToPropView = vStarLitPropViewPosition - uStarFillPositionView;
            vec3 starSurfaceToLight = -starToPropView;
            float starSurfaceFacing = max(dot(normalize(vStarLitPropViewNormal), normalize(starSurfaceToLight)), 0.0);
            float starFaceFalloff = smoothstep(0.08, 0.72, starSurfaceFacing);
            float starDistance = length(starToPropView);
            float starCone = dot(normalize(starToPropView), normalize(uStarFillDirectionView));
            float starConeFalloff = smoothstep(uStarFillOuterCos, uStarFillInnerCos, starCone);
            float starRangeFalloff = 1.0 - smoothstep(uStarFillRange * 0.78, uStarFillRange, starDistance);
            float starWarmWash = starConeFalloff * starRangeFalloff * starFaceFalloff;
            outgoingLight += vec3(1.0, 0.58, 0.34)
              * starWarmWash * uStarFillStrength;
            #include <output_fragment>`
          );
      };
      litMaterial.customProgramCacheKey = () => `${previousProgramKey}-star-fill-prop`;
      return litMaterial;
    }

    propStages[5].traverse(object => {
      if (!object.isMesh) return;
      object.material = Array.isArray(object.material)
        ? object.material.map(addStarFillToPropMaterial)
        : addStarFillToPropMaterial(object.material);
    });

    // Elliptical ground halos give the tree a soft visual anchor.
    for (let i = 0; i < 3; i++) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(2.55 + i * 0.34, 0.012, 6, 180),
        new THREE.MeshBasicMaterial({
          color: i === 1 ? 0xf1a9d0 : 0xffd9eb,
          transparent: true,
          opacity: 0.19 - i * 0.035,
          blending: THREE.AdditiveBlending
        })
      );
      halo.rotation.x = Math.PI / 2;
      halo.scale.z = 1;
      halo.position.y = 0.035 + i * 0.008;
      scene.add(halo);
    }

    // Distant colored points form a lightweight, twinkling star field.
    const STAR_COUNT = lowPower ? 850 : 1500;
    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const radius = 24 + Math.random() * 43;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.15) * 48;
      const index = i * 3;
      starPositions[index] = Math.cos(theta) * radius;
      starPositions[index + 1] = y;
      starPositions[index + 2] = Math.sin(theta) * radius;
      const color = new THREE.Color(i % 7 === 0 ? 0xffc6e2 : 0xf0d9eb);
      starColors[index] = color.r;
      starColors[index + 1] = color.g;
      starColors[index + 2] = color.b;
    }
    const starFieldGeometry = new THREE.BufferGeometry();
    starFieldGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starFieldGeometry.setAttribute("color", new THREE.BufferAttribute(starColors, 3));
    const starField = new THREE.Points(
      starFieldGeometry,
      new THREE.PointsMaterial({
        size: 0.075,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        sizeAttenuation: true
      })
    );
    scene.add(starField);

    // A small number of snow points drift down around the tree.
    const SNOW_COUNT = lowPower ? 520 : 1100;
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    const snowSpeeds = new Float32Array(SNOW_COUNT);
    const snowDrifts = new Float32Array(SNOW_COUNT);
    const snowPhases = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 20;
      snowPositions[i * 3 + 1] = -2 + Math.random() * 16;
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
      snowSpeeds[i] = 0.35 + Math.random() * 0.65;
      snowDrifts[i] = 0.45 + Math.random() * 0.55;
      snowPhases[i] = Math.random() * Math.PI * 2;
    }
    const snowGeometry = new THREE.BufferGeometry();
    snowGeometry.setAttribute("position", new THREE.BufferAttribute(snowPositions, 3));
    const snow = new THREE.Points(
      snowGeometry,
      new THREE.PointsMaterial({
        color: 0xffeff8,
        size: 0.06,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        sizeAttenuation: true
      })
    );
    scene.add(snow);

    const flakeVertices = [];
    const flakeArmLength = 0.29;
    const flakeStemWidth = flakeArmLength * 0.09;
    const appendFlakeStroke = (start, end, width) => {
      const perpendicular = new THREE.Vector2(
        -(end.y - start.y),
        end.x - start.x
      ).normalize().multiplyScalar(width * 0.5);
      const a = start.clone().add(perpendicular);
      const b = start.clone().sub(perpendicular);
      const c = end.clone().add(perpendicular);
      const d = end.clone().sub(perpendicular);
      flakeVertices.push(a.x, a.y, 0, b.x, b.y, 0, c.x, c.y, 0);
      flakeVertices.push(b.x, b.y, 0, d.x, d.y, 0, c.x, c.y, 0);
    };
    const appendFlakeJoint = (point, radius) => {
      for (let side = 0; side < 8; side++) {
        const first = side * Math.PI * 2 / 8;
        const second = (side + 1) * Math.PI * 2 / 8;
        flakeVertices.push(
          point.x, point.y, 0,
          point.x + Math.cos(first) * radius, point.y + Math.sin(first) * radius, 0,
          point.x + Math.cos(second) * radius, point.y + Math.sin(second) * radius, 0
        );
      }
    };
    for (let arm = 0; arm < 6; arm++) {
      const angle = arm * Math.PI / 3;
      const direction = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
      const end = direction.clone().multiplyScalar(flakeArmLength);
      appendFlakeStroke(direction.clone().multiplyScalar(flakeArmLength * 0.04), end, flakeStemWidth);
      appendFlakeJoint(end, flakeStemWidth * 0.5);
      for (const side of [-1, 1]) {
        for (const [position, lengthScale] of [[0.48, 0.22], [0.72, 0.18]]) {
          const branchBase = direction.clone().multiplyScalar(flakeArmLength * position);
          const branchAngle = angle + side * Math.PI / 3;
          const branchEnd = branchBase.clone().add(
            new THREE.Vector2(Math.cos(branchAngle), Math.sin(branchAngle))
              .multiplyScalar(flakeArmLength * lengthScale)
          );
          const branchWidth = flakeStemWidth * 0.72;
          appendFlakeStroke(branchBase, branchEnd, branchWidth);
          appendFlakeJoint(branchBase, branchWidth * 0.5);
          appendFlakeJoint(branchEnd, branchWidth * 0.5);
        }
      }
    }
    appendFlakeJoint(new THREE.Vector2(0, 0), flakeStemWidth * 0.8);
    const flakeGeometry = new THREE.BufferGeometry();
    flakeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(flakeVertices, 3));

    const snowflakeOrnaments = [];
    for (let i = 0; i < 11; i++) {
      const sizeRank = i / 10;
      const strand = i % 3;
      const positionInStrand = Math.floor(i / 3);
      const ornamentsOnStrand = strand === 2 ? 3 : 4;
      const t = 0.14 + positionInStrand / (ornamentsOnStrand - 1) * 0.72;
      const flake = new THREE.Group();
      flake.add(new THREE.Mesh(
        flakeGeometry,
        new THREE.MeshBasicMaterial({
          color: i < 5 ? 0xffffff : 0xf8f5ff,
          transparent: true,
          opacity: Math.min(1, 0.9 - sizeRank * 0.55 + (i < 5 ? 0.12 : 0)),
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false
        })
      ));

      const angle = t * Math.PI * 2 * ribbonTurns + strand * Math.PI * 2 / 3;
      const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      flake.position.copy(ribbonCenterAt(t, strand)).addScaledVector(radial, 0.045);
      flake.userData.finalScale = 1.05 - sizeRank * 0.38;
      flake.scale.setScalar(0);
      tree.add(flake);
      snowflakeOrnaments.push(flake);
    }

    const animatedStages = decorationStages.concat(propStages);
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const interactionSphere = new THREE.Sphere(
      new THREE.Vector3(0, TREE_HEIGHT * 0.5, 0),
      TREE_RADIUS * 1.32
    );
    const hitPoint = new THREE.Vector3();
    let pointerInside = false;
    renderer.domElement.addEventListener("pointermove", event => {
      pointer.x = (event.clientX / innerWidth) * 2 - 1;
      pointer.y = -(event.clientY / innerHeight) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      pointerInside = Boolean(raycaster.ray.intersectSphere(interactionSphere, hitPoint));
      if (pointerInside) {
        const local = tree.worldToLocal(hitPoint.clone());
        particleUniforms.uMouse.value.copy(local);
      }
      particleUniforms.uMouseActive.value = pointerInside ? 1 : 0;
    });
    renderer.domElement.addEventListener("pointerleave", () => {
      pointerInside = false;
      particleUniforms.uMouseActive.value = 0;
    });

    const clock = new THREE.Clock();
    const starWorldPosition = new THREE.Vector3();
    const starFillWorldPosition = new THREE.Vector3();
    const starFillTargetWorldPosition = new THREE.Vector3();
    const warmLightDirection = new THREE.Vector3();
    const auraViewDirection = new THREE.Vector3();
    const treeWorldQuaternion = new THREE.Quaternion();
    const cameraWorldQuaternion = new THREE.Quaternion();
    const ornamentFacingQuaternion = new THREE.Quaternion();
    function animate() {
      requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      // 相册打开或页面切到后台时暂停渲染，省电省流量
      if (suspended) return;
      if (animationStarted) ambienceTime += delta;
      if (animationStarted && elapsed < 3) elapsed = Math.min(3, elapsed + delta);
      particleUniforms.uTime.value = animationStarted
        ? elapsed + Math.max(0, ambienceTime - 3)
        : 0;

      const cycle = elapsed;
      const warmGlow = animationStarted ? THREE.MathUtils.smoothstep(ambienceTime, 0.15, 1.8) : 0;
      const sceneReveal = animationStarted ? THREE.MathUtils.smoothstep(cycle, 0.35, 1.8) : 0;
      const starReveal = animationStarted ? THREE.MathUtils.smoothstep(cycle, 2.3, 2.95) : 0;
      background.material.uniforms.uWarmGlow.value = warmGlow;
      controls.update();
      updateFocus(delta);
      star.getWorldPosition(starWorldPosition);
      starFill.getWorldPosition(starFillWorldPosition);
      starFill.target.getWorldPosition(starFillTargetWorldPosition);
      starLitPropUniforms.lightPositionView.value
        .copy(starFillWorldPosition)
        .applyMatrix4(camera.matrixWorldInverse);
      starLitPropUniforms.lightDirectionView.value
        .subVectors(starFillTargetWorldPosition, starFillWorldPosition)
        .transformDirection(camera.matrixWorldInverse);
      starSceneLight.position.copy(starWorldPosition);
      starSceneLight.intensity = warmGlow * 16;
      treeRims.forEach(rim => {
        rim.material.opacity = rim.userData.baseOpacity * sceneReveal;
      });
      const ribbonReveal = animationStarted ? Math.min(1, cycle / 1.15) : 0;
      ribbonMaterials.forEach(material => { material.uniforms.uReveal.value = ribbonReveal; });
      starBeam.material.uniforms.uReveal.value = starReveal;
      for (const stage of animatedStages) {
        const order = stage.userData.revealOrder;
        const progress = animationStarted
          ? THREE.MathUtils.smoothstep(cycle, 0.82 + order * 0.24, 1.32 + order * 0.24)
          : 0;
        const spring = progress + Math.sin(progress * Math.PI) * 0.18;
        stage.scale.setScalar(spring);
      }
      if (cycle < 3) tree.rotation.y = Math.max(0, cycle - 2.25) * 0.12;
      else tree.rotation.y += delta * 0.12;
      star.rotation.y = Math.sin(ambienceTime * 0.7) * 0.1;
      star.rotation.z = Math.sin(ambienceTime * 0.9) * 0.025;
      star.scale.setScalar(starReveal * (1 + Math.sin(ambienceTime * 2.1) * 0.025));
      starLight.intensity = starReveal * (2.4 + Math.sin(ambienceTime * 2.4) * 0.3);
      starFill.intensity = starReveal * 3.2;
      for (const bulb of baseBulbs) {
        bulb.material.emissiveIntensity =
          bulb.baseIntensity + Math.max(0, Math.sin(ambienceTime * 2.1 + bulb.phase)) * 0.48
          + lightBurst * 1.5;
      }
      starField.rotation.y = animationStarted ? ambienceTime * 0.003 : 0;

      const snowAttribute = snowGeometry.attributes.position;
      for (let i = 0; animationStarted && i < SNOW_COUNT; i++) {
        const index = i * 3;
        snowPositions[index + 1] -= snowSpeeds[i] * delta;
        snowPositions[index] += snowDrifts[i] * delta;
        snowPositions[index] += Math.sin(ambienceTime * 0.55 + snowPhases[i]) * delta * 0.045;
        if (snowPositions[index + 1] < -3 || snowPositions[index] > 11) {
          snowPositions[index + 1] = 10 + Math.random() * 5;
          snowPositions[index] = -11 - Math.random() * 3;
          snowPositions[index + 2] = (Math.random() - 0.5) * 18;
        }
      }
      snowAttribute.needsUpdate = true;

      tree.getWorldQuaternion(treeWorldQuaternion);
      camera.getWorldQuaternion(cameraWorldQuaternion);
      ornamentFacingQuaternion.copy(treeWorldQuaternion).invert().multiply(cameraWorldQuaternion);
      snowflakeOrnaments.forEach((ornament, ornamentIndex) => {
        ornament.quaternion.copy(ornamentFacingQuaternion);
        const reveal = animationStarted
          ? THREE.MathUtils.smoothstep(cycle, 1.05 + ornamentIndex * 0.075, 1.55 + ornamentIndex * 0.075)
          : 0;
        ornament.scale.setScalar(ornament.userData.finalScale * reveal);
      });
      warmLightDirection.subVectors(starWorldPosition, camera.position).normalize();
      background.material.uniforms.uWarmDirection.value.copy(warmLightDirection);
      starAura.position.copy(starWorldPosition);
      starAura.position.addScaledVector(camera.getWorldDirection(auraViewDirection), -0.08);
      starAura.quaternion.copy(camera.quaternion);
      starAuraMaterial.uniforms.uGlow.value =
        starReveal * (0.68 + Math.sin(ambienceTime * 1.8) * 0.04);

      // 主礼盒：未打开时轻微呼吸光，打开时盒盖抬起、缎带松开、暖光绽放
      const giftPulse = 0.5 + Math.sin(ambienceTime * 1.8) * 0.5;
      if (giftState.opened) {
        giftState.openProgress = Math.min(
          1,
          giftState.openProgress + delta / (reducedMotion ? 0.35 : 1.1)
        );
      }
      const openProgress = giftState.openProgress;
      const lidLift = THREE.MathUtils.smoothstep(openProgress, 0, 1);
      const ribbonAway = THREE.MathUtils.smoothstep(openProgress, 0.04, 0.62);
      giftLid.position.y = GIFT_SIZE * 0.78 + lidLift * 0.7;
      giftLid.rotation.z = -lidLift * 0.3;
      giftLid.rotation.x = lidLift * 0.12;
      giftRibbons.scale.set(1 + ribbonAway * 0.3, Math.max(0.02, 1 - ribbonAway), 1 + ribbonAway * 0.3);
      giftRibbons.position.y = -ribbonAway * 0.12;
      giftRibbons.visible = ribbonAway < 0.7;
      giftBodyMaterial.emissiveIntensity = 0.24 + (giftState.opened ? 0 : giftPulse * 0.22) + openProgress * 0.3;
      giftLidMaterial.emissiveIntensity = 0.26 + (giftState.opened ? 0 : giftPulse * 0.24) + openProgress * 0.3;
      giftHalo.material.opacity = giftState.opened
        ? 0.34 + Math.sin(ambienceTime * 2.4) * 0.05
        : 0.14 + giftPulse * 0.18;
      giftHalo.scale.setScalar(2.4 + openProgress * 1.5);
      giftWarmLight.intensity = openProgress * 4.2 * (0.92 + Math.sin(ambienceTime * 3.1) * 0.08);

      // 小苹果：慢慢自转，被点到时鼓一下，小灯一颗颗亮起来
      applePulse = Math.max(0, applePulse - delta * 1.6);
      appleRoot.rotation.y += delta * 0.16;
      const appleSquash = Math.sin(applePulse * Math.PI) * 0.09;
      appleBody.scale.set(1 + appleSquash, 0.95 - appleSquash, 1 + appleSquash);
      appleHalo.material.opacity =
        (appleGemCount / APPLE_GEM_LIMIT) * 0.16 + applePulse * 0.5
        + Math.sin(ambienceTime * 1.7) * 0.02;
      for (const gem of appleGems) {
        const expansion = gem.userData.shown ? 1 : 0.0001;
        if (gem.userData.popAt < 1) {
          gem.userData.popAt = Math.min(1, gem.userData.popAt + delta / 0.42);
        }
        const pop = gem.userData.popAt;
        const spring = 1 + Math.sin(pop * Math.PI) * 0.5;
        gem.scale.setScalar(expansion * Math.min(1, pop * 1.6) * spring);
        gem.material.emissiveIntensity =
          0.8 + Math.sin(ambienceTime * 3 + gem.userData.phase) * 0.22 + applePulse;
      }

      // 两个小女孩与小 Santa：轻微呼吸/摇摆
      characterGroup.children.forEach((character, characterIndex) => {
        const phase = character.userData.phase;
        character.position.y =
          character.userData.baseY + Math.sin(ambienceTime * 1.5 + phase) * 0.022;
        character.material.rotation =
          character.userData.sway * Math.sin(ambienceTime * 0.9 + phase);
        character.material.opacity = animationStarted
          ? THREE.MathUtils.smoothstep(cycle, 1.05 + characterIndex * 0.2, 1.75 + characterIndex * 0.2)
          : 0;
      });

      // 回忆装饰球：发光呼吸 + 上传成功后的弹出动画
      lightBurst = Math.max(0, lightBurst - delta * 0.55);
      memoryOrnaments.forEach(ornament => {
        const phase = ornament.userData.phase;
        ornament.userData.sphere.material.emissiveIntensity =
          0.95 + Math.sin(ambienceTime * 2.2 + phase) * 0.2 + lightBurst * 1.8;
        ornament.userData.halo.material.opacity =
          0.38 + Math.sin(ambienceTime * 2.4 + phase) * 0.1 + lightBurst * 0.45;
        if (ornament.userData.popAt < 1) {
          ornament.userData.popAt = Math.min(1, ornament.userData.popAt + delta / 0.6);
          const pop = ornament.userData.popAt;
          const spring = 1 + Math.sin(pop * Math.PI) * 0.32;
          ornament.scale.setScalar(Math.min(1, pop * 1.5) * spring);
        }
      });

      composer.render();
    }

    function resize() {
      const width = innerWidth;
      const height = innerHeight;
      camera.aspect = width / height;
      if (!focusState.active && !giftState.opened) {
        camera.position.z = width < 600 ? 21 : 15.5;
      }
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.2 : 1.6));
      renderer.setSize(width, height);
      composer.setSize(width, height);
      particleUniforms.uDpr.value = renderer.getPixelRatio();
      ribbonMaterials.forEach(material => {
        material.uniforms.uWidthNdc.value = ribbonWidthNdc();
      });
    }
    /* ---------------- 主礼盒：可点击、可打开 ---------------- */
    const giftAnchor = propRingPoint(1);
    const GIFT_SIZE = 1.12;
    const mainGift = new THREE.Group();
    mainGift.position.set(giftAnchor.x, 0.04, giftAnchor.z);
    mainGift.rotation.y = giftAnchor.angle * 0.55;
    propStages[5].add(mainGift);

    const giftBodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xe994bd,
      emissive: 0xb04a7e,
      emissiveIntensity: 0.24,
      roughness: 0.26,
      metalness: 0.1
    });
    const giftLidMaterial = new THREE.MeshStandardMaterial({
      color: 0xf7b6d3,
      emissive: 0xc2608f,
      emissiveIntensity: 0.26,
      roughness: 0.24,
      metalness: 0.12
    });
    const giftRibbonMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe4a6,
      emissive: 0x8a5632,
      emissiveIntensity: 0.34,
      roughness: 0.3
    });

    const giftBody = new THREE.Mesh(
      new THREE.BoxGeometry(GIFT_SIZE, GIFT_SIZE * 0.78, GIFT_SIZE),
      giftBodyMaterial
    );
    giftBody.position.y = GIFT_SIZE * 0.39;
    mainGift.add(giftBody);

    const giftRibbons = new THREE.Group();
    const ribbonBandVertical = new THREE.Mesh(
      new THREE.BoxGeometry(GIFT_SIZE * 0.15, GIFT_SIZE * 0.8, GIFT_SIZE * 1.02),
      giftRibbonMaterial
    );
    ribbonBandVertical.position.y = GIFT_SIZE * 0.4;
    const ribbonBandHorizontal = new THREE.Mesh(
      new THREE.BoxGeometry(GIFT_SIZE * 1.02, GIFT_SIZE * 0.8, GIFT_SIZE * 0.15),
      giftRibbonMaterial
    );
    ribbonBandHorizontal.position.y = GIFT_SIZE * 0.4;
    giftRibbons.add(ribbonBandVertical, ribbonBandHorizontal);
    mainGift.add(giftRibbons);

    const giftLid = new THREE.Group();
    giftLid.position.y = GIFT_SIZE * 0.78;
    const giftLidPlate = new THREE.Mesh(
      new THREE.BoxGeometry(GIFT_SIZE * 1.06, GIFT_SIZE * 0.16, GIFT_SIZE * 1.06),
      giftLidMaterial
    );
    giftLidPlate.position.y = GIFT_SIZE * 0.08;
    giftLid.add(giftLidPlate);
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(GIFT_SIZE * 0.14, GIFT_SIZE * 0.03, 6, 18),
        giftRibbonMaterial
      );
      loop.position.set(side * GIFT_SIZE * 0.13, GIFT_SIZE * 0.19, 0);
      loop.rotation.y = side * 0.32;
      loop.rotation.z = side * 0.18;
      giftLid.add(loop);
    }
    const giftKnot = new THREE.Mesh(
      new THREE.SphereGeometry(GIFT_SIZE * 0.075, 10, 8),
      giftRibbonMaterial
    );
    giftKnot.position.y = GIFT_SIZE * 0.19;
    giftLid.add(giftKnot);
    mainGift.add(giftLid);

    const giftGlowTexture = createGlowTexture(THREE, "#ffc487", 128);
    const giftHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: giftGlowTexture,
      color: 0xffd2a1,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    giftHalo.scale.setScalar(2.4);
    giftHalo.position.y = GIFT_SIZE * 0.52;
    mainGift.add(giftHalo);

    const giftWarmLight = new THREE.PointLight(0xffb27a, 0, 6.5, 2);
    giftWarmLight.position.y = GIFT_SIZE * 0.9;
    mainGift.add(giftWarmLight);

    // 手机上礼盒很小，用不可见的碰撞球扩大点击区域
    const giftHitArea = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 8, 6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    giftHitArea.position.y = GIFT_SIZE * 0.45;
    giftHitArea.userData.isGiftHitArea = true;
    mainGift.add(giftHitArea);

    const giftState = { opened: false, openProgress: 0, flash: 0 };
    let lightBurst = 0;

    function openGift() {
      if (giftState.opened) return;
      giftState.opened = true;
      lightBurst = 1;
    }

    /* ---------------- 可以一起装饰的小苹果 ---------------- */
    // 摆在树前最靠里的空地上：不和礼盒的点击球重叠，手机上也在画面里
    const appleRoot = new THREE.Group();
    appleRoot.position.set(0.35, 0.03, 4.6);
    appleRoot.rotation.y = 0.35;
    propStages[5].add(appleRoot);

    const APPLE_RADIUS = 0.36;
    const appleBody = new THREE.Mesh(
      new THREE.SphereGeometry(APPLE_RADIUS, 26, 20),
      new THREE.MeshPhysicalMaterial({
        color: 0xd93a45,
        emissive: 0x6d1220,
        emissiveIntensity: 0.34,
        roughness: 0.28,
        metalness: 0.06,
        clearcoat: 0.72,
        clearcoatRoughness: 0.24
      })
    );
    appleBody.scale.set(1, 0.95, 1);
    appleBody.position.y = APPLE_RADIUS * 0.98;
    appleRoot.add(appleBody);

    const appleStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.028, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0x7c4a2c, roughness: 0.6 })
    );
    appleStem.position.y = APPLE_RADIUS * 1.96;
    appleStem.rotation.z = 0.14;
    appleRoot.add(appleStem);

    const appleLeaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 8),
      new THREE.MeshStandardMaterial({
        color: 0x5f9b58,
        emissive: 0x1d3a1c,
        emissiveIntensity: 0.32,
        roughness: 0.42
      })
    );
    appleLeaf.scale.set(1.5, 0.28, 0.72);
    appleLeaf.position.set(0.11, APPLE_RADIUS * 1.94, 0.02);
    appleLeaf.rotation.z = 0.5;
    appleRoot.add(appleLeaf);

    const appleHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createGlowTexture(THREE, "#ffd0a0", 96),
      color: 0xffb98a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    appleHalo.scale.setScalar(1.15);
    appleHalo.position.y = APPLE_RADIUS * 1.2;
    appleRoot.add(appleHalo);

    // 每点一下苹果就挂一颗小灯，慢慢把它装饰满；数量记在本机，下次打开还在
    const APPLE_GEM_LIMIT = 22;
    const APPLE_GEM_KEY = "xmas-apple-gems";
    const appleGemColors = [0xffd77b, 0xff8fba, 0xd7b4ff, 0xfff0c8, 0x93e0c8];
    const appleGems = [];
    const appleGemGeometry = new THREE.SphereGeometry(0.032, 8, 6);
    let appleGemCount = 0;
    let applePulse = 0;

    function appleGemPoint(index) {
      // 黄金角螺旋，保证小灯均匀铺在苹果表面而不挤在一起
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      const t = (index + 0.5) / APPLE_GEM_LIMIT;
      const y = 1 - t * 1.62;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = index * goldenAngle;
      return new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring)
        .multiplyScalar(APPLE_RADIUS * 1.02);
    }

    function ensureAppleGems() {
      while (appleGems.length < APPLE_GEM_LIMIT) {
        const index = appleGems.length;
        const color = appleGemColors[index % appleGemColors.length];
        const gem = new THREE.Mesh(
          appleGemGeometry,
          new THREE.MeshPhysicalMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.9,
            roughness: 0.18,
            metalness: 0.12,
            clearcoat: 0.6
          })
        );
        const point = appleGemPoint(index);
        gem.position.set(point.x, point.y + APPLE_RADIUS * 0.98, point.z);
        gem.userData.phase = index * 0.6;
        gem.userData.shown = index < appleGemCount;
        gem.userData.popAt = 1;
        gem.scale.setScalar(gem.userData.shown ? 1 : 0.0001);
        appleRoot.add(gem);
        appleGems.push(gem);
      }
    }

    function readAppleGems() {
      try {
        const stored = Number(localStorage.getItem(APPLE_GEM_KEY));
        if (!Number.isFinite(stored)) return 0;
        return Math.max(0, Math.min(APPLE_GEM_LIMIT, Math.round(stored)));
      } catch {
        return 0;
      }
    }

    function writeAppleGems(value) {
      try {
        localStorage.setItem(APPLE_GEM_KEY, String(value));
      } catch {
        // 隐私模式下写不进去也没关系，只是下次不记得
      }
    }

    function decorateApple() {
      ensureAppleGems();
      applePulse = 1;
      if (appleGemCount >= APPLE_GEM_LIMIT) {
        // 已经挂满：每点一次就让所有小灯重新闪一遍
        appleGems.forEach(gem => { gem.userData.popAt = 0; });
        onAppleActivate(appleGemCount, true);
        return;
      }
      appleGemCount += 1;
      const gem = appleGems[appleGemCount - 1];
      gem.userData.shown = true;
      gem.userData.popAt = 0;
      writeAppleGems(appleGemCount);
      onAppleActivate(appleGemCount, appleGemCount >= APPLE_GEM_LIMIT);
    }

    appleGemCount = readAppleGems();
    ensureAppleGems();

    // 手机上苹果很小，用不可见的碰撞球扩大点击区域
    const appleHitArea = new THREE.Mesh(
      new THREE.SphereGeometry(APPLE_RADIUS * 1.6, 8, 6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    appleHitArea.position.y = APPLE_RADIUS;
    appleRoot.add(appleHitArea);

    /* ---------------- 两个小女孩 + 小 Santa ---------------- */
    const characterGroup = new THREE.Group();
    scene.add(characterGroup);

    function placeCharacter(sprite, x, z, height, facing) {
      sprite.position.set(x, height / 2 + 0.02, z);
      sprite.userData.baseY = sprite.position.y;
      sprite.userData.phase = Math.random() * Math.PI * 2;
      sprite.userData.sway = facing;
      sprite.material.opacity = 0;
      characterGroup.add(sprite);
      return sprite;
    }

    const girlBig = placeCharacter(createGirlCharacter(THREE, { variant: "a", height: 1.62 }), -0.72, 3.92, 1.62, 0.02);
    const girlSmall = placeCharacter(createGirlCharacter(THREE, { variant: "b", height: 1.42 }), 2.14, 3.88, 1.42, -0.018);
    const miniSanta = placeCharacter(createSantaCharacter(THREE, { height: 0.95 }), 2.46, 1.72, 0.95, 0.01);

    /* ---------------- 回忆装饰球 ---------------- */
    const MEMORY_ORNAMENT_LIMIT = 8;
    const memoryOrnamentGroup = new THREE.Group();
    tree.add(memoryOrnamentGroup);
    const memoryOrnaments = new Map();
    const memoryOrnamentSlots = [
      { y: 1.28, angle: -0.62 },
      { y: 2.32, angle: 0.34 },
      { y: 3.34, angle: -0.18 },
      { y: 4.24, angle: 0.72 },
      { y: 5.12, angle: -0.44 },
      { y: 1.82, angle: 0.98 },
      { y: 2.84, angle: -1.05 },
      { y: 3.86, angle: 1.22 }
    ];
    const memoryOrnamentPalette = [0xff9ec4, 0xffd88a, 0xd7b4ff, 0xfff0c8];
    const memoryOrnamentGeometry = new THREE.SphereGeometry(0.135, 16, 12);
    const memoryOrnamentHaloTexture = createGlowTexture(THREE, "#ffc2dd", 96);

    function createMemoryOrnament(memory, index) {
      const slot = memoryOrnamentSlots[index];
      const radius = canopyRadiusAt(slot.y) * 1.06;
      const group = new THREE.Group();
      group.position.set(Math.cos(slot.angle) * radius, slot.y, Math.sin(slot.angle) * radius);
      group.userData.memoryId = memory.id;
      group.userData.phase = index * 0.7;

      const color = memoryOrnamentPalette[index % memoryOrnamentPalette.length];
      const sphere = new THREE.Mesh(
        memoryOrnamentGeometry,
        new THREE.MeshPhysicalMaterial({
          color,
          emissive: color,
          emissiveIntensity: 1.1,
          metalness: 0.18,
          roughness: 0.16,
          clearcoat: 0.85
        })
      );
      group.add(sphere);

      const cap = new THREE.Mesh(baubleCapGeometry, baubleGold);
      cap.scale.setScalar(0.16);
      cap.position.y = 0.135 * 0.9;
      group.add(cap);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: memoryOrnamentHaloTexture,
        color,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      halo.scale.setScalar(0.95);
      group.add(halo);
      group.userData.halo = halo;
      group.userData.sphere = sphere;

      // 扩大点击范围，方便手机点中
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 6, 5),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      group.add(hit);

      memoryOrnamentGroup.add(group);
      return group;
    }

    function syncMemoryOrnaments(memories) {
      const nextIds = new Set(memories.slice(0, MEMORY_ORNAMENT_LIMIT).map(memory => memory.id));
      for (const [id, group] of memoryOrnaments) {
        if (nextIds.has(id)) continue;
        memoryOrnamentGroup.remove(group);
        group.userData.sphere.material.dispose();
        group.userData.halo.material.dispose();
        memoryOrnaments.delete(id);
      }
      memories.slice(0, MEMORY_ORNAMENT_LIMIT).forEach((memory, index) => {
        if (memoryOrnaments.has(memory.id)) return;
        const group = createMemoryOrnament(memory, index);
        group.scale.setScalar(0);
        group.userData.popAt = 0;
        memoryOrnaments.set(memory.id, group);
      });
    }

    function popMemoryOrnament(id) {
      const group = memoryOrnaments.get(id);
      if (group) group.userData.popAt = 0;
    }

    /* ---------------- 点击交互 ---------------- */
    const clickRaycaster = new THREE.Raycaster();
    const clickPointer = new THREE.Vector2();
    let pointerDownAt = null;

    renderer.domElement.addEventListener("pointerdown", event => {
      pointerDownAt = { x: event.clientX, y: event.clientY, time: performance.now() };
    });

    renderer.domElement.addEventListener("pointerup", event => {
      if (!pointerDownAt) return;
      const moved = Math.hypot(event.clientX - pointerDownAt.x, event.clientY - pointerDownAt.y);
      const elapsedMs = performance.now() - pointerDownAt.time;
      pointerDownAt = null;
      if (moved > 12 || elapsedMs > 900) return;

      clickPointer.x = (event.clientX / innerWidth) * 2 - 1;
      clickPointer.y = -(event.clientY / innerHeight) * 2 + 1;
      clickRaycaster.setFromCamera(clickPointer, camera);

      // 礼盒可以反复点：第一次开盒，之后用来再看一次这封信
      const giftHits = clickRaycaster.intersectObjects([giftHitArea, giftBody, giftLid], true);
      if (giftHits.length) {
        onGiftActivate();
        return;
      }

      // 两个小女孩也是「点得动」的引导角色，点她们等于点礼盒
      if (clickRaycaster.intersectObjects([girlBig, girlSmall], false).length) {
        onGiftActivate();
        return;
      }

      // 小苹果：点一下就挂一颗小灯
      if (clickRaycaster.intersectObject(appleHitArea, false).length) {
        decorateApple();
        return;
      }

      const ornamentHits = clickRaycaster.intersectObjects([...memoryOrnaments.values()], true);
      if (ornamentHits.length) {
        let node = ornamentHits[0].object;
        while (node && !node.userData.memoryId) node = node.parent;
        if (node?.userData.memoryId) {
          onMemoryOrnamentActivate(node.userData.memoryId);
          return;
        }
      }

      if (clickRaycaster.intersectObject(star, false).length) {
        onStarActivate();
      }
    });

    /* ---------------- 镜头轻微拉近 ---------------- */
    const focusState = {
      active: false,
      progress: 0,
      duration: 1.5,
      fromPosition: new THREE.Vector3(),
      toPosition: new THREE.Vector3(),
      fromTarget: new THREE.Vector3(),
      toTarget: new THREE.Vector3()
    };

    function focusOnGift() {
      if (focusState.active) return Promise.resolve();
      const giftWorld = new THREE.Vector3();
      mainGift.getWorldPosition(giftWorld);
      const duration = reducedMotion ? 0.35 : 1.5;
      focusState.active = true;
      focusState.progress = 0;
      focusState.duration = duration;
      focusState.fromPosition.copy(camera.position);
      focusState.toPosition.set(giftWorld.x * 1.4, 2.35, giftWorld.z + 5.4);
      focusState.fromTarget.copy(controls.target);
      focusState.toTarget.set(giftWorld.x, 0.72, giftWorld.z);
      controls.enabled = false;
      controls.minDistance = 2.4;
      return new Promise(resolve => {
        focusState.resolve = resolve;
      });
    }

    function updateFocus(delta) {
      if (!focusState.active) return;
      focusState.progress = Math.min(1, focusState.progress + delta / focusState.duration);
      const eased = THREE.MathUtils.smoothstep(focusState.progress, 0, 1);
      camera.position.lerpVectors(focusState.fromPosition, focusState.toPosition, eased);
      controls.target.lerpVectors(focusState.fromTarget, focusState.toTarget, eased);
      controls.update();
      if (focusState.progress >= 1) {
        focusState.active = false;
        controls.enabled = true;
        controls.minDistance = 7;
        focusState.resolve?.();
        focusState.resolve = null;
      }
    }

    /* ---------------- 状态与对外 API ---------------- */
    let suspended = false;

    function start() {
      if (animationStarted) return;
      animationStarted = true;
      elapsed = 0;
      document.body.classList.add("started");
    }

    function flashLights() {
      lightBurst = 1;
    }

    function setSuspended(value) {
      suspended = value;
    }

    const giftScreenPoint = new THREE.Vector3();

    function getGiftScreenPosition() {
      mainGift.getWorldPosition(giftScreenPoint);
      giftScreenPoint.y += GIFT_SIZE * 1.05;
      giftScreenPoint.project(camera);
      return {
        x: (giftScreenPoint.x * 0.5 + 0.5) * innerWidth,
        y: (-giftScreenPoint.y * 0.5 + 0.5) * innerHeight,
        visible: giftScreenPoint.z < 1
      };
    }

    addEventListener("resize", resize);
    resize();
    animate();

    return {
      start,
      openGift,
      focusOnGift,
      syncMemoryOrnaments,
      popMemoryOrnament,
      flashLights,
      setSuspended,
      getGiftScreenPosition
    };
    }
