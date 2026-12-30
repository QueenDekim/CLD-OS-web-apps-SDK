import { useLaunchDocument } from '@cld-os/web-apps-sdk';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent, MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import {
  AmbientLight, Box3, Color, DirectionalLight, GridHelper, Group, LoadingManager, Mesh, MeshStandardMaterial,
  Object3D, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer,
} from 'three';
import type { BufferGeometry } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const modelType = /\.(glb|gltf|obj|stl|ply|fbx)$/i;
function mesh(geometry: BufferGeometry) {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshStandardMaterial({
    color: geometry.getAttribute('color') ? 0xffffff : 0x6ba4c2, vertexColors: Boolean(geometry.getAttribute('color')),
  }));
}
function dispose(model: Object3D) {
  model.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
}
async function readModel(file: File, resources: File[]) {
  const manager = new LoadingManager();
  const urls = new Map(resources.map(item => [item.name, URL.createObjectURL(item)]));
  manager.setURLModifier(url => {
    if (/^(?:blob|data):/.test(url)) return url;
    const name = decodeURIComponent(url.split('/').at(-1) || '');
    const resolved = urls.get(name);
    if (!resolved) throw new Error(`Missing asset ${name}`);
    return resolved;
  });
  try {
    const extension = file.name.match(modelType)![1].toLowerCase();
    if (extension === 'obj') return new OBJLoader(manager).parse(await file.text());
    if (extension === 'glb' || extension === 'gltf') {
      const data = extension === 'glb' ? await file.arrayBuffer() : await file.text();
      const result = await new GLTFLoader(manager).parseAsync(data, '');
      return result.scene;
    }
    const bytes = await file.arrayBuffer();
    if (extension === 'stl') return mesh(new STLLoader(manager).parse(bytes));
    if (extension === 'ply') return mesh(new PLYLoader(manager).parse(bytes));
    return new FBXLoader(manager).parse(bytes, '');
  } finally { for (const url of urls.values()) URL.revokeObjectURL(url); }
}

type Stage = { scene: Scene; camera: PerspectiveCamera; controls: OrbitControls; model?: Object3D };
function Viewer() {
  const { t, connected, busy: choosing, documentRequest } = useShell();
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>();
  const generation = useRef(0);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  function reset(active: Stage) {
    active.camera.position.set(3.8, 2.6, 4.7);
    active.controls.target.set(0, 0, 0);
    active.controls.update();
  }
  useEffect(() => {
    const target = viewport.current!;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ antialias: true }); }
    catch { setNotice('WebGL unavailable'); return; }
    const scene = new Scene();
    scene.background = new Color(0x192b36);
    scene.add(new AmbientLight(0xffffff, 1.6), new GridHelper(12, 24, 0x427078, 0x304650));
    const light = new DirectionalLight(0xffffff, 2.1);
    light.position.set(4, 8, 5); scene.add(light);
    const camera = new PerspectiveCamera(43, 1, .02, 100);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    target.append(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    const active: Stage = { scene, camera, controls };
    stage.current = active;
    reset(active);
    const size = new ResizeObserver(() => {
      renderer.setSize(target.clientWidth, target.clientHeight);
      camera.aspect = target.clientWidth / Math.max(1, target.clientHeight);
      camera.updateProjectionMatrix();
    });
    size.observe(target);
    renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
    return () => {
      generation.current++; stage.current = undefined;
      if (active.model) dispose(active.model);
      size.disconnect(); renderer.setAnimationLoop(null); controls.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  async function load(files: File[]) {
    const file = files.find(item => modelType.test(item.name));
    if (!file || files.reduce((sum, item) => sum + item.size, 0) > 128 * 1024 * 1024) {
      setNotice(t('Выберите поддерживаемую модель размером до 128 МиБ', 'Drop a supported model up to 128 MiB'));
      return;
    }
    const active = stage.current;
    if (!active) return;
    const current = ++generation.current;
    setBusy(true); setNotice('');
    let model: Object3D | undefined;
    try {
      model = await readModel(file, files);
      if (current !== generation.current) { dispose(model); return; }
      const bounds = new Box3().setFromObject(model);
      const size = bounds.getSize(new Vector3());
      const max = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(max) || max <= 0) throw new Error(t('В модели нет геометрии', 'The model has no geometry'));
      const view = new Group();
      model.position.sub(bounds.getCenter(new Vector3()));
      view.add(model);
      view.scale.setScalar(4 / max);
      if (active.model) { active.scene.remove(active.model); dispose(active.model); }
      active.model = view; active.scene.add(view);
      reset(active); setName(file.name);
    } catch (error) {
      if (model) dispose(model);
      if (current === generation.current) setNotice(error instanceof Error ? error.message : String(error));
    } finally { if (current === generation.current) setBusy(false); }
  }
  const openModel = () => void documentRequest({ action: 'open' }).then(file => {
        if (file?.error) setNotice(file.error);
        else if (file?.contents && file.name) void load([new File([file.contents], file.name)]);
      });
  useLaunchDocument(connected && !choosing, openModel);
  return <Frame className="model-app" onDragOver={(event: DragEvent) => event.preventDefault()} onDrop={(event: DragEvent) => {
    event.preventDefault(); void load([...event.dataTransfer.files]);
  }}
    onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="model-toolbar">
      <Button disabled={!connected || choosing} onClick={openModel}>{t('Открыть модель', 'Open model')}</Button>
      <span>{name || t('Перетащите модель и её файлы сюда', 'Drop a model and its asset files')}</span>
      <Button onClick={() => { if (stage.current) reset(stage.current); }}>{t('Сбросить вид', 'Reset view')}</Button>
    </Frame>
    <div className="model-canvas" ref={viewport} aria-label={t('Просмотр модели', 'Model preview')}/>
    <Frame role="status">{busy ? t('Загрузка…', 'Loading…') : notice || 'GLB · glTF · OBJ · STL · PLY · FBX'}</Frame>
  </Frame>;
}
createRoot(document.getElementById('root')!).render(<Viewer/>);
