import {
  AmbientLight, BoxGeometry, BufferGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, Raycaster, Scene, Shape, TorusGeometry,
  Vector2, WebGLRenderer, type Intersection,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type FlowScene = {
  hitTest: (x: number, y: number) => number | null;
  highlight: (index: number | null) => void;
  select: (index: number) => void;
  dispose: () => void;
};

const positions = [-2.48, 0, 2.48];
const actionDuration = 1_120;
const clampUnit = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (value: number) => 1 - (1 - value) ** 3;

export function createFlowScene(canvas: HTMLCanvasElement, initial: number, onReady: (ready: boolean) => void): FlowScene | null {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!context) return null;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);

  // The panel owns the palette used by the scene and its CSS fallback.
  const styles = getComputedStyle(canvas);
  const colors = new Map<string, string>();
  function color(name: string) {
    const existing = colors.get(name);
    if (existing !== undefined) return existing;
    const value = styles.getPropertyValue(`--${name}`).trim();
    colors.set(name, value);
    return value;
  }
  const scene = new Scene();
  const camera = new OrthographicCamera(-4, 4, 2, -2, 0.1, 28);
  camera.position.set(1.35, 4.8, 10);
  camera.lookAt(0, 0.81, 0);
  scene.add(new AmbientLight(color('flow-light'), 1.4));
  const key = new DirectionalLight(color('flow-paper'), 2.25);
  key.position.set(-3, 7, 5);
  const rim = new DirectionalLight(color('flow-glow'), 1.8);
  rim.position.set(4, 3, -4);
  scene.add(key, rim);

  const geometries = new Set<BufferGeometry>();
  const materials = new Set<MeshBasicMaterial | MeshStandardMaterial>();
  const matte = (color: string, metalness = 0) => {
    const material = new MeshStandardMaterial({ color, metalness, roughness: 0.46 });
    materials.add(material);
    return material;
  };
  function mesh(parent: Group | Scene, geometry: BufferGeometry, material: MeshBasicMaterial | MeshStandardMaterial,
    x = 0, y = 0, z = 0) {
    geometries.add(geometry);
    const object = new Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  function box(parent: Group | Scene, material: MeshStandardMaterial, width: number, height: number, depth: number,
    x = 0, y = 0, z = 0, radius = 0.04) {
    const geometry = radius ? new RoundedBoxGeometry(width, height, depth, 2, radius) : new BoxGeometry(width, height, depth);
    return mesh(parent, geometry, material, x, y, z);
  }

  const base = matte(color('flow-edge'));
  const platform = matte(color('flow-platform'), 0.18);
  const lilac = matte(color('flow-soft'), 0.12);
  const violet = matte(color('flow-body'), 0.1);
  const ink = matte(color('flow-detail'));
  const white = matte(color('flow-light'));
  const mint = matte(color('flow-coins'), 0.09);
  const darkMint = matte(color('mint'));
  const trim = matte(color('flow-coin-edge'), 0.12);

  box(scene, base, 6.45, 0.13, 0.42, 0, -0.27);
  const rail = new BoxGeometry(0.39, 0.019, 0.045);
  const railLights = positions.slice(1).map((x) => {
    const material = new MeshBasicMaterial({ color: color('flow-rail') });
    materials.add(material);
    for (const offset of [-0.24, 0.24]) mesh(scene, rail, material, x - 1.24 + offset, -0.191, 0.13);
    return material;
  });

  const stations = positions.map((x, index) => {
    const pedestal = new Group();
    pedestal.position.x = x;
    scene.add(pedestal);
    box(pedestal, base, 1.93, 0.21, 1.53, 0, -0.19);
    box(pedestal, platform, 1.82, 0.105, 1.44, 0, -0.047);
    const indicator = new MeshBasicMaterial({ color: color('flow-rail') });
    materials.add(indicator);
    mesh(pedestal, new BoxGeometry(0.56, 0.037, 0.018), indicator, 0, -0.155, 0.764);
    const model = new Group();
    model.rotation.y = [-0.26, -0.22, -0.24][index];
    pedestal.add(model);
    return { model, indicator, lift: 0 };
  });

  const proposal = stations[0].model;
  box(proposal, violet, 1.39, 1.05, 0.16, -0.11, 0.74, -0.14, 0.1).rotation.z = 0.14;
  box(proposal, lilac, 1.55, 1.13, 0.18, 0.04, 0.83, 0.035, 0.09).rotation.z = -0.05;
  box(proposal, ink, 1.28, 0.69, 0.034, 0.04, 0.93, 0.137, 0.04);
  const play = new Shape().moveTo(-0.105, -0.149).lineTo(0.147, 0).lineTo(-0.105, 0.149).closePath();
  const playIcon = mesh(proposal, new ExtrudeGeometry(play, { depth: 0.033, bevelEnabled: false }), white, 0.04, 0.96, 0.16);
  box(proposal, violet, 0.92, 0.025, 0.012, 0.04, 0.69, 0.163, 0.006);
  const progressBar = box(proposal, white, 0.92, 0.025, 0.012, 0.04, 0.69, 0.17, 0.006);
  box(proposal, white, 0.45, 0.043, 0.027, -0.29, 0.447, 0.14, 0.018);
  box(proposal, violet, 0.35, 0.043, 0.027, 0.18, 0.447, 0.14, 0.018);

  const vault = stations[1].model;
  box(vault, ink, 1.48, 1.22, 1.02, 0, 0.66, 0, 0.13);
  box(vault, violet, 1.33, 1.13, 0.18, 0, 0.66, 0.48, 0.12);
  box(vault, lilac, 1.11, 0.92, 0.13, 0.03, 0.66, 0.57, 0.09);
  box(vault, ink, 0.47, 0.07, 0.19, 0, 1.27, 0.07, 0.025);
  const slotLight = new MeshBasicMaterial({ color: color('flow-soft') });
  materials.add(slotLight);
  mesh(vault, new RoundedBoxGeometry(0.31, 0.032, 0.065, 2, 0.012), slotLight, 0, 1.31, 0.06);
  const wheel = new Group();
  wheel.position.set(0.05, 0.66, 0.675);
  vault.add(wheel);
  mesh(wheel, new TorusGeometry(0.226, 0.057, 8, 28), ink);
  const spindle = mesh(wheel, new CylinderGeometry(0.1, 0.1, 0.068, 16), white, 0, 0, 0.01);
  spindle.rotation.x = Math.PI / 2;
  for (const angle of [0, Math.PI / 3, -Math.PI / 3]) {
    box(wheel, ink, 0.42, 0.044, 0.029, 0, 0, -0.015, 0).rotation.z = angle;
  }
  mesh(wheel, new CylinderGeometry(0.046, 0.046, 0.035, 12), white, 0.222, 0, 0.025).rotation.x = Math.PI / 2;
  for (const y of [0.38, 0.94]) box(vault, ink, 0.12, 0.16, 0.11, -0.55, y, 0.62);

  const payout = stations[2].model;
  const coinGeometry = new CylinderGeometry(0.61, 0.61, 0.105, 36);
  for (const [i, x] of [[0, -0.19], [1, -0.13], [2, -0.2]]) {
    mesh(payout, coinGeometry, i === 2 ? mint : trim, x, 0.13 + i * 0.108, 0.19);
  }
  const paid = new Group();
  paid.position.set(0.14, 0.91, 0.03);
  paid.rotation.set(-0.14, -0.13, -0.12);
  payout.add(paid);
  mesh(paid, coinGeometry, mint).rotation.x = Math.PI / 2;
  mesh(paid, new TorusGeometry(0.49, 0.022, 8, 36), trim, 0, 0, 0.057);
  box(paid, darkMint, 0.26, 0.071, 0.038, -0.14, -0.058, 0.076, 0.024).rotation.z = -Math.PI / 4;
  box(paid, darkMint, 0.48, 0.071, 0.038, 0.096, 0.047, 0.076, 0.024).rotation.z = Math.PI / 4;

  // Isolate emissive materials so a shared color doesn't light up a second model or a moving coin.
  const modelMaterials = stations.map(({ model }) => {
    const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    model.traverse((part) => {
      if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return;
      const base = part.material;
      let material = copies.get(base);
      if (!material) {
        material = base.clone();
        material.emissive.copy(base.color);
        material.emissiveIntensity = 0;
        copies.set(base, material);
        materials.add(material);
      }
      part.material = material;
    });
    return [...copies.values()];
  });

  const transferGeometry = new CylinderGeometry(0.105, 0.105, 0.051, 18);
  const transferCoins = [0, 1, 2].map(() => mesh(scene, transferGeometry, white));

  // Slightly wider bounds make the models easier to tap without making the rail or background interactive.
  const hitMaterial = new MeshBasicMaterial();
  materials.add(hitMaterial);
  const hitTargets: Mesh[] = [
    mesh(proposal, new BoxGeometry(1.88, 1.36, 0.53), hitMaterial, 0, 0.86),
    mesh(vault, new BoxGeometry(1.73, 1.48, 1.22), hitMaterial, 0, 0.72, 0.1),
    mesh(payout, new BoxGeometry(1.77, 1.57, 1.18), hitMaterial, 0, 0.76, 0.18),
  ];
  const hitLayer = 1;
  for (const target of hitTargets) target.layers.set(hitLayer);
  const raycaster = new Raycaster();
  raycaster.layers.set(hitLayer);
  const coordinates = new Vector2();
  const hits: Intersection<Mesh>[] = [];

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let selected = initial;
  let highlighted: number | null = null;
  let frame: number | null = null;
  let previous = 0;
  let actionTime = actionDuration;
  let suspended = false;
  const targetLift = 0.22;

  function draw() {
    if (!suspended) renderer.render(scene, camera);
  }
  function hitTest(x: number, y: number) {
    if (suspended) return null;
    const { left, top, right, bottom, width, height } = canvas.getBoundingClientRect();
    if (!width || !height || x < left || x > right || y < top || y > bottom) return null;
    coordinates.set(2 * (x - left) / width - 1, 1 - 2 * (y - top) / height);
    raycaster.setFromCamera(coordinates, camera);
    hits.length = 0;
    raycaster.intersectObjects(hitTargets, false, hits);
    return hits.length ? hitTargets.indexOf(hits[0].object) : null;
  }
  function appearance() {
    for (const [index, station] of stations.entries()) {
      const lit = index === highlighted;
      const isPayout = index === 2;
      const signal = index <= selected ? (isPayout ? color('flow-coins') : color('flow-soft')) : color('flow-rail');
      station.indicator.color.set(lit ? (isPayout ? color('flow-mint-glow') : color('flow-light')) : signal);
      for (const material of modelMaterials[index]) material.emissiveIntensity = lit ? 0.36 : 0;
    }
    for (const [index, light] of railLights.entries()) {
      light.color.set(index < selected ? (selected === 2 ? color('flow-coins') : color('flow-soft')) : color('flow-rail'));
    }
  }
  function highlight(index: number | null) {
    if (highlighted === index) return;
    highlighted = index;
    if (index === null) delete canvas.dataset.highlighted;
    else canvas.dataset.highlighted = String(index + 1);
    appearance();
    if (frame === null) draw();
  }
  function updateModels(step: number) {
    let moving = false;
    for (const [index, station] of stations.entries()) {
      const target = index === selected ? targetLift : 0;
      station.lift += (target - station.lift) * step;
      if (Math.abs(target - station.lift) < 0.001) station.lift = target;
      moving ||= station.lift !== target;
      station.model.position.y = station.lift;
      station.model.scale.setScalar(1 + station.lift * 0.34);
    }
    return moving;
  }
  function paintAction(phase: number) {
    const presenting = selected === 0;
    const collecting = selected === 1;
    const releasing = selected === 2;
    const progress = presenting ? 0.12 + 0.88 * easeOut(phase) : 0.23;
    progressBar.scale.x = progress;
    progressBar.position.x = -0.42 + 0.46 * progress;
    playIcon.scale.setScalar(presenting ? 1 + 0.23 * Math.sin(Math.PI * phase) : 1);

    wheel.rotation.z = collecting ? 0.76 * easeOut(clampUnit((phase - 0.43) / 0.57)) : 0;
    slotLight.color.set(collecting && phase > 0.45 ? color('flow-light') : color('flow-platform'));
    const approval = releasing ? easeOut(clampUnit((phase - 0.36) / 0.64)) : 1;
    paid.rotation.y = -0.13 - (1 - approval) * 1.34;
    paid.position.y = 0.91 + 0.15 * Math.sin(Math.PI * approval);

    for (const [index, coin] of transferCoins.entries()) {
      const flight = (phase - index * 0.12 - 0.05) / 0.58;
      coin.visible = (collecting || releasing) && flight > 0 && flight < 1;
      if (!coin.visible) continue;
      const arc = Math.sin(Math.PI * flight);
      coin.material = collecting ? white : mint;
      coin.position.set(
        collecting ? -1.43 + 1.43 * flight : 0.61 + 1.63 * flight,
        collecting ? 0.54 + (0.82 + stations[1].lift) * flight + 0.5 * arc : 0.52 - 0.12 * flight + 0.57 * arc,
        collecting ? 0.35 : 0.53,
      );
      coin.rotation.set(0.58 + Math.PI * flight, Math.PI * flight, -0.25);
      coin.scale.setScalar(Math.min(1, flight * 8, (1 - flight) * 8));
    }
  }
  function animate(now: number) {
    frame = null;
    const elapsed = Math.min(now - previous, 48);
    previous = now;
    const moving = updateModels(1 - Math.exp(-elapsed / 66));
    actionTime = Math.min(actionDuration, actionTime + elapsed);
    paintAction(actionTime / actionDuration);
    draw();
    if ((moving || actionTime < actionDuration) && !suspended) frame = requestAnimationFrame(animate);
  }
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }
  function settle() {
    stop();
    actionTime = actionDuration;
    updateModels(1);
    paintAction(1);
    draw();
  }
  function select(index: number) {
    selected = index;
    appearance();
    actionTime = 0;
    if (motion.matches) settle();
    else if (frame === null && !suspended) {
      previous = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || suspended) return;
    const aspect = width / height;
    const vertical = Math.max(3.05, 7.62 / aspect);
    camera.left = -vertical * aspect / 2;
    camera.right = -camera.left;
    camera.top = vertical / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    renderer.setSize(width, height, false);
    draw();
    onReady(true);
  }
  function loseContext(event: Event) {
    event.preventDefault();
    stop();
    suspended = true;
    highlight(null);
    onReady(false);
  }
  function restoreContext() {
    suspended = false;
    settle();
    resize();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener('webglcontextlost', loseContext);
  canvas.addEventListener('webglcontextrestored', restoreContext);
  motion.addEventListener('change', settle);
  appearance();
  updateModels(1);
  paintAction(1);
  resize();
  return { hitTest, highlight, select, dispose() {
    stop();
    delete canvas.dataset.highlighted;
    observer.disconnect();
    motion.removeEventListener('change', settle);
    canvas.removeEventListener('webglcontextlost', loseContext);
    canvas.removeEventListener('webglcontextrestored', restoreContext);
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    renderer.dispose();
  } };
}
