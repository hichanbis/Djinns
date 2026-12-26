#!/usr/bin/env node
/**
 * Djinns — Inspecteur Visuel & Vidéo Multimodal
 *
 * Modes :
 *   --mode showroom     Charge les 4 personnages + dromadaire via /src/engine/modelLoader.ts,
 *                       capture lineup, gros plans matériaux/outlines et vidéo WebM 30 fps
 *                       double-angle (Face 3/4 + Profil).
 *   --mode playthrough  Parcourt le jeu réel (Exploration/Menu si présent, Scène 1.1, Combat,
 *                       Scène 1.2), capture PNG par plan + WebM par séquence, vérifie les logs
 *                       console/HTTP et détecte les intersections acteurs/rochers.
 *   --mode all          Exécute showroom puis playthrough.
 *
 * Options :
 *   --preview              Parcours de production sur dist/ (sans sonde de collision)
 *   --capture <mode>       deterministic (30 fps, FFmpeg) ou realtime (MediaRecorder), benchmark sans capture
 *   --out <dir>              Dossier de sortie (par défaut dans os.tmpdir(), hors dépôt)
 *   --actors <csv>           Filtre showroom : cassim,mahdi,leader,axe,camel
 *   --animator             Enregistre les transitions du moteur sur le premier personnage du showroom
 *   --clips <csv>            Filtre de noms de clips en vidéo showroom
 *   --sequences <csv>        Filtre playthrough : exploration-menu,scene11,battle,scene12
 *   --width <px>             Largeur viewport (défaut 1280)
 *   --height <px>            Hauteur viewport (défaut 720)
 *   --fail-on-collision      Échoue (exit 1) si une collision acteur/rocher est détectée
 */

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { captureViewport, createEncoder, FPS, installFrameClock } from './frameCapture.mjs';
import { measureFrameIntervals, startFrameMonitor } from './frameMonitor.mjs';
import { measureWebmTiming } from './webmTiming.mjs';
import { createServer, preview } from 'vite';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '../..');
const ALL_ACTORS = ['cassim', 'mahdi', 'leader', 'axe', 'camel'];
const ALL_SEQUENCES = ['exploration-menu', 'scene11', 'battle', 'scene12'];

function parseArgs(argv) {
  const options = {
    mode: 'showroom',
    capture: 'deterministic',
    out: null,
    actors: [...ALL_ACTORS],
    clips: null,
    sequences: null,
    width: 1280,
    height: 720,
    failOnCollision: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Option manquante après ${arg}`);
      i += 1;
      return argv[i];
    };
    if (arg === '--mode') {
      options.mode = next().toLowerCase();
      if (!['showroom', 'playthrough', 'all'].includes(options.mode)) {
        throw new Error(`Mode inconnu : ${options.mode} (attendu : showroom, playthrough ou all)`);
      }
    } else if (arg === '--preview') {
      options.preview = true;
    } else if (arg === '--capture') {
      options.capture = next();
      if (!['deterministic', 'realtime', 'benchmark'].includes(options.capture)) throw new Error('Capture inconnue : ' + options.capture);
    } else if (arg === '--out') {
      options.out = path.resolve(next());
    } else if (arg === '--actors') {
      options.actors = next().split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const unknown = options.actors.filter((a) => !ALL_ACTORS.includes(a));
      if (unknown.length > 0) throw new Error(`Acteurs showroom inconnus : ${unknown.join(', ')}`);
    } else if (arg === '--animator') {
      options.animator = true;
    } else if (arg === '--clips') {
      options.clips = next().split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--sequences') {
      options.sequences = next().split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const unknown = options.sequences.filter((s) => !ALL_SEQUENCES.includes(s));
      if (unknown.length > 0) throw new Error(`Séquences playthrough inconnues : ${unknown.join(', ')}`);
    } else if (arg === '--width') {
      options.width = Number.parseInt(next(), 10);
    } else if (arg === '--height') {
      options.height = Number.parseInt(next(), 10);
    } else if (arg === '--fail-on-collision') {
      options.failOnCollision = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/project/Inspect-Visuals.mjs [--mode showroom|playthrough|all] [--capture deterministic|realtime|benchmark] [--preview] [--out <dir>] [--actors cassim,mahdi,leader,axe,camel] [--clips <csv>] [--animator] [--sequences scene11,battle,scene12] [--width 1280] [--height 720] [--fail-on-collision]',
      );
      process.exit(0);
    } else {
      throw new Error(`Argument inconnu : ${arg}`);
    }
  }

  if (options.capture === 'benchmark' && (options.mode !== 'playthrough' || !options.preview || options.sequences)) {
    throw new Error('Le benchmark exige --mode playthrough --preview et le parcours complet.');
  }
  if (options.preview && (options.mode !== 'playthrough' || options.failOnCollision)) {
    throw new Error('--preview exige --mode playthrough sans --fail-on-collision.');
  }
  if (!options.out) {
    options.out = path.join(os.tmpdir(), 'djinns-inspect', `${options.mode}-${Date.now()}`);
  }
  return options;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 5173;
      srv.close(() => resolve(port));
    });
  });
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Aucun exécutable Chrome ou Edge trouvé. Définis CHROME_PATH ou installe Chrome/Edge. Vérifiés : ${candidates.join(', ')}`,
  );
}

const SHOWROOM_HTML = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <link rel="icon" href="data:," />
  <title>Djinns Visual Showroom</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #1e2430; }
    #stage { width: 100%; height: 100%; position: relative; }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div id="stage"></div>
  <script type="module">
    import * as THREE from 'three';
    import { CharacterAnimator, motionProfiles } from '/src/engine/animation/CharacterAnimator.ts';
    import { loadCelModel } from '/src/engine/modelLoader.ts';

    const ACTORS = {
      cassim: {
        label: 'Cassim',
        url: './models/cassim-mixamo.glb',
        lineupX: -2.45,
        lineupZ: 0,
        lineupYaw: 0.14,
        closeupHeight: 1.12,
        closeupDist: 2.15,
        defaultClips: ['Idle', 'Walk', 'Run', 'TalkCalm', 'BattleIdle', 'Attack', 'RokokoCalame', 'LeapBack', 'Dodge', 'ProtectMahdi', 'RideIdle'],
        maxDefaultClips: 4,
      },
      mahdi: {
        label: 'Mahdi',
        url: './models/mahdi-mixamo.glb',
        lineupX: -1.15,
        lineupZ: 0.15,
        lineupYaw: 0.1,
        closeupHeight: 1.02,
        closeupDist: 1.95,
        defaultClips: ['Idle', 'Walk', 'TalkShrug', 'BattleIdle', 'Attack', 'LeapBack', 'WoundStumbleKneel', 'RideIdle'],
        maxDefaultClips: 3,
      },
      leader: {
        label: 'Chef Al Ras',
        url: './models/al-ras-leader-mixamo.glb',
        lineupX: 0.25,
        lineupZ: 0.05,
        lineupYaw: -0.1,
        closeupHeight: 1.18,
        closeupDist: 2.35,
        defaultClips: ['ApproachSheathed', 'DrawGreatSword', 'BattleIdle', 'Attack', 'LeapBack', 'Defeat'],
        maxDefaultClips: 3,
      },
      axe: {
        label: 'Sbire Hache',
        url: './models/al-ras-axe-mixamo.glb',
        lineupX: 1.65,
        lineupZ: 0.15,
        lineupYaw: -0.16,
        closeupHeight: 1.12,
        closeupDist: 2.3,
        defaultClips: ['BattleIdle', 'Walk', 'Attack', 'LeapBack', 'Hit', 'Defeat'],
        maxDefaultClips: 3,
      },
      camel: {
        label: 'Dromadaire',
        url: './models/bala-camel.glb',
        lineupX: 3.65,
        lineupZ: -0.2,
        lineupYaw: -0.68,
        closeupHeight: 1.38,
        closeupDist: 2.85,
        defaultClips: ['Idle', 'Walk', 'Run', 'CrouchDown'],
        maxDefaultClips: 4,
      },
    };

    const stage = document.getElementById('stage');
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x6da4d8);
    scene.fog = new THREE.FogExp2(0xdcc39e, 0.012);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    stage.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffeed9, 0x976c54, 1.8);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffdfae, 2.35);
    sun.position.set(8, 15, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(2048);
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    sun.shadow.camera.far = 45;
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.01;
    scene.add(sun);

    const rimFill = new THREE.DirectionalLight(0xd9e8ff, 0.45);
    rimFill.position.set(-7, 6, -9);
    scene.add(rimFill);

    // Sky gradient matching desert horizon
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        horizon: { value: new THREE.Color(0xe5c49a) },
        zenith: { value: new THREE.Color(0x5d96cc) },
      },
      vertexShader: [
        'varying vec3 vPos;',
        'void main() {',
        '  vPos = position;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\\n'),
      fragmentShader: [
        'uniform vec3 horizon;',
        'uniform vec3 zenith;',
        'varying vec3 vPos;',
        'void main() {',
        '  float t = smoothstep(0.0, 0.55, normalize(vPos).y);',
        '  gl_FragColor = vec4(mix(horizon, zenith, t), 1.0);',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\\n'),
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), skyMat));

    // Calibrated ground plane at y = 0 with metric grid for foot-contact inspection
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshLambertMaterial({ color: 0xd9b88c }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(24, 24, 0x8a6d4b, 0xb8966e);
    grid.position.y = 0.002;
    grid.material.opacity = 0.35;
    grid.material.transparent = true;
    scene.add(grid);

    const mainCamera = new THREE.PerspectiveCamera(42, width / height, 0.08, 200);
    const sideCamera = new THREE.PerspectiveCamera(42, 460 / height, 0.08, 200);

    const loaded = new Map();

    function setFacialMorphs(root, weights = {}) {
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.morphTargetDictionary || !obj.morphTargetInfluences) return;
        for (const [name, index] of Object.entries(obj.morphTargetDictionary)) {
          obj.morphTargetInfluences[index] = weights[name] ?? 0;
        }
      });
    }

    function configureProps(id, root, showWeapons, sheathed = false, showWound = false) {
      if (id === 'cassim') {
        const sword = root.getObjectByName('BattleSword');
        const calame = root.getObjectByName('BattleCalame');
        if (sword) sword.visible = showWeapons;
        if (calame) calame.visible = showWeapons;
      } else if (id === 'mahdi') {
        const sword = root.getObjectByName('BattleSword');
        const wound = root.getObjectByName('BattleWound');
        if (sword) sword.visible = showWeapons;
        if (wound) wound.visible = showWound;
        for (const detailName of ['MahdiEyes', 'MahdiGlassRims']) {
          const detail = root.getObjectByName(detailName);
          if (detail) detail.frustumCulled = false;
        }
      } else if (id === 'leader') {
        const drawn = root.getObjectByName('AlRasWeapon');
        const sheathedObj = root.getObjectByName('AlRasSheathedWeapon');
        const drawObj = root.getObjectByName('AlRasDrawWeapon');
        if (drawn) drawn.visible = !sheathed;
        if (sheathedObj) sheathedObj.visible = sheathed;
        if (drawObj) drawObj.visible = false;
      }
    }

    function setClip(entry, clipName, timeSec = 0) {
      entry.mixer.stopAllAction();
      const clip = entry.clips.get(clipName)
        ?? entry.clips.get('Idle')
        ?? entry.clips.get('BattleIdle')
        ?? entry.animations[0];
      if (!clip) return null;
      const action = entry.mixer.clipAction(clip);
      action.reset().play();
      entry.mixer.setTime(timeSec % Math.max(clip.duration, 0.001));
      entry.root.updateMatrixWorld(true);
      return clip;
    }

    function inspectEntry(id, model) {
      let skinnedMeshCount = 0;
      let meshCount = 0;
      let maxBones = 0;
      const morphTargets = new Set();
      model.root.traverse((obj) => {
        if (obj.isMesh) {
          meshCount += 1;
          if (obj.isSkinnedMesh) {
            skinnedMeshCount += 1;
            maxBones = Math.max(maxBones, obj.skeleton?.bones?.length ?? 0);
          }
          if (obj.morphTargetDictionary) {
            for (const name of Object.keys(obj.morphTargetDictionary)) morphTargets.add(name);
          }
        }
      });
      model.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model.root);
      return {
        id,
        url: ACTORS[id].url,
        meshCount,
        skinnedMeshCount,
        boneCount: maxBones,
        morphTargets: [...morphTargets],
        bounds: {
          minY: Number(box.min.y.toFixed(3)),
          maxY: Number(box.max.y.toFixed(3)),
          height: Number((box.max.y - box.min.y).toFixed(3)),
        },
        clips: model.animations.map((clip) => ({
          name: clip.name,
          duration: Number(clip.duration.toFixed(3)),
        })),
      };
    }

    function renderSingle(cam) {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      cam.aspect = width / height;
      cam.updateProjectionMatrix();
      renderer.render(scene, cam);
    }

    function renderDual(frontCam, profileCam) {
      const leftWidth = Math.round(width * 0.64);
      const rightWidth = width - leftWidth;
      renderer.setScissorTest(true);

      renderer.setViewport(0, 0, leftWidth, height);
      renderer.setScissor(0, 0, leftWidth, height);
      frontCam.aspect = leftWidth / height;
      frontCam.updateProjectionMatrix();
      renderer.render(scene, frontCam);

      renderer.setViewport(leftWidth, 0, rightWidth, height);
      renderer.setScissor(leftWidth, 0, rightWidth, height);
      profileCam.aspect = rightWidth / height;
      profileCam.updateProjectionMatrix();
      renderer.render(scene, profileCam);

      renderer.setScissorTest(false);
    }

    window.__showroom = {
      async load(actorIds) {
        const inventory = [];
        for (const id of actorIds) {
          const spec = ACTORS[id];
          const model = await loadCelModel(spec.url);
          const root = model.root;
          root.visible = false;
          scene.add(root);
          const mixer = new THREE.AnimationMixer(root);
          const clips = new Map(model.animations.map((c) => [c.name, c]));
          const entry = { id, spec, root, mixer, clips, animations: model.animations };
          configureProps(id, root, id === 'cassim' || id === 'mahdi', false);
          setClip(entry, clips.has('Idle') ? 'Idle' : 'BattleIdle', 0.2);
          loaded.set(id, entry);
          inventory.push(inspectEntry(id, model));
        }
        return inventory;
      },

      async recordAnimator() {
        const entry = [...loaded.values()].find(e => e.id !== 'camel');
        if (!entry) throw new Error('Choisir au moins un personnage bipède avec --animator');
        const { root, clips, id } = entry;
        entry.mixer.stopAllAction();
        configureProps(id, root, false);
        const actor = new THREE.Group();
        scene.add(actor);
        actor.add(root);
        root.visible = true;
        actor.position.z = -4;
        const animator = new CharacterAnimator(root, clips, actor, ground, motionProfiles[id]);
        const states = [];
        const target = new THREE.Vector3(1, 1.65, -2);
        let held = false;
        let time = 0;
        animator.locomote(0, 0);
        animator.update(0);
        mainCamera.position.set(1.35, 1.35, -1.2);
        mainCamera.lookAt(0, 0.93, -4);
        sideCamera.position.set(3.35, 1.1, -4);
        sideCamera.lookAt(0, 0.93, -4);
        renderDual(mainCamera, sideCamera);
        await new Promise(resolve => requestAnimationFrame(resolve));
        window.__djinnsRecorder.start('CharacterAnimator', { splitRatio: 0.64, limitFps: 30 });
        // Hold the opening pose while the VP9 encoder starts, before advancing the mixer.
        const fps = window.__djinnsRecorder.fixedFps;
        if (!fps) await new Promise(resolve => setTimeout(resolve, 2000));
        let frame = 0;
        let last = performance.now();
        while (time < 9) {
          let dt;
          if (fps) {
            dt = 1 / fps;
            time = ++frame / fps;
          } else {
            const now = await new Promise(resolve => requestAnimationFrame(resolve));
            if (now - last < 30) continue;
            dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            time += dt;
          }
          const speed = time < 1.5 || time >= 5.2 ? 0 : time < 2.8 || time > 4.2 ? 1.1 : 4.1;
          const heading = time < 3.2 ? 0 : time < 5.8 ? 0.44 : time < 7.3 ? 2 : 0.44;
          animator.locomote(speed, heading);
          animator.setSpeaking(time < 1.3);
          animator.setExpression(time < 1.3 ? 'smile' : 'serious');
          if (!held && time >= 5.55) {
            animator.freeze(0.078);
            held = true;
          }
          actor.translateZ(speed * dt);
          animator.lookAt(time < 1.3 ? target : undefined);
          animator.update(dt);
          if (states.at(-1) !== animator.state.clip) states.push(animator.state.clip);
          const { x, z } = actor.position;
          mainCamera.position.set(x + 1.35, 1.35, z + 2.8);
          mainCamera.lookAt(x, 0.93, z);
          sideCamera.position.set(x + 3.35, 1.1, z);
          sideCamera.lookAt(x, 0.93, z);
          renderDual(mainCamera, sideCamera);
          if (fps) await window.__djinnsRecorder.capture();
        }
        const video = await window.__djinnsRecorder.stop();
        animator.reset();
        scene.add(root);
        scene.remove(actor);
        root.visible = false;
        return { video, states };
      },

      renderLineup(angle = 'front') {
        for (const entry of loaded.values()) {
          entry.root.visible = true;
          entry.root.position.set(entry.spec.lineupX, 0, entry.spec.lineupZ);
          entry.root.rotation.set(0, entry.spec.lineupYaw, 0);
          configureProps(entry.id, entry.root, true, false);
          const pose = entry.clips.has('Idle') ? 'Idle' : 'BattleIdle';
          setClip(entry, pose, 0.25);
        }
        if (angle === 'front') {
          mainCamera.position.set(0.45, 1.85, 6.45);
          mainCamera.lookAt(0.45, 1.05, 0);
        } else {
          mainCamera.position.set(0.45, 2.05, -6.35);
          mainCamera.lookAt(0.45, 1.05, 0);
        }
        renderSingle(mainCamera);
      },

      renderCloseup(target) {
        for (const entry of loaded.values()) entry.root.visible = false;
        if (target === 'enemies') {
          const leader = loaded.get('leader');
          const axe = loaded.get('axe');
          if (leader) {
            leader.root.visible = true;
            leader.root.position.set(-0.68, 0, 0);
            leader.root.rotation.set(0, 0.28, 0);
            configureProps('leader', leader.root, true, false);
            setClip(leader, 'BattleIdle', 0.2);
          }
          if (axe) {
            axe.root.visible = true;
            axe.root.position.set(0.68, 0, 0.12);
            axe.root.rotation.set(0, -0.28, 0);
            setClip(axe, 'BattleIdle', 0.2);
          }
          mainCamera.position.set(0, 1.38, 3.05);
          mainCamera.lookAt(0, 1.05, 0);
          renderSingle(mainCamera);
          return true;
        }
        const entry = loaded.get(target);
        if (!entry) return false;
        entry.root.visible = true;
        entry.root.position.set(0, 0, 0);
        if (target === 'camel') {
          entry.root.rotation.set(0, -0.78, 0);
          setClip(entry, 'Idle', 0.15);
          mainCamera.position.set(0.35, 1.92, 2.95);
          mainCamera.lookAt(0.0, 1.38, 0.0);
        } else {
          entry.root.rotation.set(0, 0.25, 0);
          configureProps(target, entry.root, true, false);
          setClip(entry, target === 'cassim' ? 'BattleIdle' : 'Idle', 0.2);
          mainCamera.position.set(0.15, entry.spec.closeupHeight + 0.22, entry.spec.closeupDist);
          mainCamera.lookAt(0, entry.spec.closeupHeight, 0);
        }
        renderSingle(mainCamera);
        return true;
      },

      renderFacesShowcase() {
        for (const entry of loaded.values()) {
          entry.root.visible = false;
          setFacialMorphs(entry.root, {});
        }
        const slots = [
          { id: 'cassim', x: -0.46, yOff: 0.0, morphs: { expr_serious: 0.9 } },
          { id: 'mahdi', x: 0.0, yOff: 0.09, morphs: { expr_pain: 1.0 } },
          { id: 'leader', x: 0.46, yOff: -0.14, morphs: { expr_serious: 0.85, mouth_talk: 0.35 } },
        ].filter((slot) => loaded.has(slot.id));
        if (slots.length === 0) return false;
        const centerX = slots.reduce((s, a) => s + a.x, 0) / slots.length;
        for (const slot of slots) {
          const entry = loaded.get(slot.id);
          entry.root.visible = true;
          entry.root.position.set(slot.x - centerX, slot.yOff, 0);
          entry.root.rotation.set(0, 0.08, 0);
          configureProps(slot.id, entry.root, false, false, false);
          setClip(entry, 'Idle', 0.1);
          setFacialMorphs(entry.root, slot.morphs);
        }
        mainCamera.position.set(0, 1.54, 1.42);
        mainCamera.lookAt(0, 1.49, 0);
        renderSingle(mainCamera);
        for (const slot of slots) {
          const entry = loaded.get(slot.id);
          entry.root.position.set(0, 0, 0);
          setFacialMorphs(entry.root, {});
        }
        return true;
      },

      renderMountedShowcase() {
        const cassim = loaded.get('cassim');
        const camel = loaded.get('camel');
        if (!cassim || !camel) return false;
        for (const entry of loaded.values()) entry.root.visible = false;
        camel.root.visible = true;
        camel.root.position.set(0, 0, 0);
        camel.root.rotation.set(0, -0.75, 0);
        setClip(camel, 'Idle', 0.15);
        const saddle = camel.root.getObjectByName('RiderSocket');
        if (!saddle) return false;
        cassim.root.visible = true;
        saddle.add(cassim.root);
        cassim.root.position.set(0, 0, 0);
        cassim.root.rotation.set(0, 0, 0);
        configureProps('cassim', cassim.root, false, false, false);
        setClip(cassim, cassim.clips.has('RideIdle') ? 'RideIdle' : 'Ride', 0.2);
        mainCamera.position.set(0.35, 2.08, 2.85);
        mainCamera.lookAt(0, 1.55, 0);
        renderSingle(mainCamera);
        scene.add(cassim.root);
        cassim.root.position.set(0, 0, 0);
        return true;
      },

      async renderWeaponsShowcase() {
        for (const entry of loaded.values()) entry.root.visible = false;
        const specs = [
          { url: '/sources/3d/mahdi-scimitar.glb', x: -0.44, targetLen: 0.42, rotY: 0.22 },
          { url: '/sources/3d/Cassim-sword.glb', x: 0.0, targetLen: 0.77, rotY: 1.38 },
          { url: '/sources/3d/Calame.glb', x: 0.46, targetLen: 0.34, rotY: -0.18 },
        ];
        const group = new THREE.Group();
        let count = 0;
        for (const item of specs) {
          try {
            const loadedProp = await loadCelModel(item.url, 1.35);
            const root = loadedProp.root;
            root.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(root);
            const size = box.getSize(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const scale = item.targetLen / maxDim;
            root.scale.setScalar(scale);
            root.updateMatrixWorld(true);
            const scaledBox = new THREE.Box3().setFromObject(root);
            const center = scaledBox.getCenter(new THREE.Vector3());
            root.position.set(item.x - center.x, 0.56 - center.y, -center.z);
            root.rotation.y = item.rotY;
            group.add(root);
            count += 1;
          } catch {
            // Optional prop file not yet generated
          }
        }
        if (count === 0) return false;
        scene.add(group);
        mainCamera.position.set(0.0, 0.62, 1.48);
        mainCamera.lookAt(0.0, 0.56, 0.0);
        renderSingle(mainCamera);
        scene.remove(group);
        return true;
      },

      async recordMotionShowcase(actorIds, clipFilter) {
        const plan = [];
        for (const id of actorIds) {
          const entry = loaded.get(id);
          if (!entry) continue;
          let chosen = [];
          if (clipFilter && clipFilter.length > 0) {
            chosen = clipFilter.filter((name) => entry.clips.has(name));
          } else {
            const seen = new Set();
            for (const candidate of entry.spec.defaultClips) {
              if (entry.clips.has(candidate) && !seen.has(candidate)) {
                chosen.push(candidate);
                seen.add(candidate);
                if (chosen.length >= entry.spec.maxDefaultClips) break;
              }
            }
            if (chosen.length === 0 && entry.animations.length > 0) {
              chosen.push(entry.animations[0].name);
            }
          }
          for (const clipName of chosen) plan.push({ id, entry, clipName });
        }

        if (plan.length === 0) return null;

        window.__djinnsRecorder.start('Showroom Multi-Angles', { splitRatio: 0.64 });
        const recordedClips = [];

        for (const step of plan) {
          for (const e of loaded.values()) e.root.visible = false;
          const { id, entry, clipName } = step;
          entry.root.visible = true;
          entry.root.position.set(0, 0, 0);
          entry.root.rotation.set(0, 0, 0);

          const isSheathed = clipName.includes('Sheathed') || clipName === 'DrawGreatSword';
          const isCombat = /Battle|Attack|Sword|Calame|Ability|Guard|Draw|Dodge|Hit|Defeat|Focus|Dash|Leap|Protect|Victory/i.test(clipName);
          const isWound = /Wound|Poisoned/i.test(clipName);
          configureProps(id, entry.root, isCombat, isSheathed, isWound);
          setFacialMorphs(entry.root, {});
          const leaderSheathed = id === 'leader' ? entry.root.getObjectByName('AlRasSheathedWeapon') : null;
          const leaderDraw = id === 'leader' ? entry.root.getObjectByName('AlRasDrawWeapon') : null;
          const leaderDrawn = id === 'leader' ? entry.root.getObjectByName('AlRasWeapon') : null;

          const clip = setClip(entry, clipName, 0);
          if (!clip) continue;
          const fps = window.__djinnsRecorder.fixedFps;
          const duration = Math.min(2.1, Math.max(1.25, clip.duration));
          const playDuration = fps ? Math.ceil(duration * fps) / fps : duration;
          let frame = 0;
          recordedClips.push({ actor: id, clip: clipName, clipDuration: Number(clip.duration.toFixed(3)), recordedSec: Number(playDuration.toFixed(2)) });

          const isCamel = id === 'camel';
          const focusY = isCamel ? 1.25 : 0.96;
          const frontDist = isCamel ? 4.4 : 3.05;
          const sideDist = isCamel ? 4.5 : 3.2;

          mainCamera.position.set(frontDist * 0.34, focusY + 0.52, frontDist * 0.94);
          mainCamera.lookAt(0, focusY, 0);
          sideCamera.position.set(sideDist, focusY + 0.36, 0.05);
          sideCamera.lookAt(0, focusY, 0);

          const startMs = performance.now();
          let lastMs = startMs;
          while (true) {
            let dt, elapsed;
            if (fps) {
              dt = 1 / fps;
              elapsed = ++frame / fps;
            } else {
              const now = await new Promise(resolve => requestAnimationFrame(resolve));
              dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
              lastMs = now;
              elapsed = (now - startMs) / 1000;
            }
            entry.mixer.update(dt);
            const blinkPulse = Math.max(0, Math.sin(elapsed * 2.1) - 0.92) / 0.08;
            const morphs = { blink: blinkPulse };
            if (/Talk/i.test(clipName)) {
              morphs.mouth_talk = 0.45 + 0.45 * Math.sin(elapsed * 11.0);
            } else if (/Wound|Poisoned|Hit|Defeat/i.test(clipName)) {
              morphs.expr_pain = 0.92;
            } else if (isCombat) {
              morphs.expr_serious = 0.85;
            }
            setFacialMorphs(entry.root, morphs);
            if (id === 'leader' && clipName === 'DrawGreatSword' && leaderSheathed && leaderDraw && leaderDrawn) {
              const phase = (elapsed % Math.max(clip.duration, 0.001)) / Math.max(clip.duration, 0.001);
              leaderSheathed.visible = phase < 10 / 48;
              leaderDraw.visible = phase >= 10 / 48 && phase < 47 / 48;
              leaderDrawn.visible = phase >= 47 / 48;
            }
            entry.root.updateMatrixWorld(true);
            window.__djinnsRecorder.setLabel(
              entry.spec.label + ' · ' + clipName + ' (' + elapsed.toFixed(2) + 's) | Gauche: Face 3/4 · Droite: Profil',
            );
            renderDual(mainCamera, sideCamera);
            if (fps) await window.__djinnsRecorder.capture();
            if (elapsed >= playDuration) break;
          }
        }

        const video = await window.__djinnsRecorder.stop();
        return { video, recordedClips };
      },
    };
  </script>
</body>
</html>`;

function createInspectVitePlugin() {
  return {
    name: 'djinns-inspect-plugin',
    configureServer(srv) {
      srv.middlewares.use(async (req, res, next) => {
        if (req.url === '/favicon.ico') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.url && (req.url === '/__showroom.html' || req.url.startsWith('/__showroom.html?'))) {
          try {
            const transformed = await srv.transformIndexHtml('/__showroom.html', SHOWROOM_HTML);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(transformed);
            return;
          } catch (error) {
            next(error);
            return;
          }
        }
        next();
      });
    },
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/');
      if (normalized.endsWith('/src/engine/DesertScene.ts') && code.includes('this.animate();')) {
        return {
          code: code.replace(
            'this.animate();',
            'this.animate();\n    window.__djinnsDesertScene = this;',
          ),
          map: null,
        };
      }
      return null;
    },
  };
}

const INIT_RECORDER_SCRIPT = (fixedFps) => {
  // Ensure WebGL canvases keep their drawing buffer so 2D compositing captures every frame cleanly.
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function patchedGetContext(type, attrs) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
      return originalGetContext.call(this, type, { ...(attrs || {}), preserveDrawingBuffer: true });
    }
    return originalGetContext.call(this, type, attrs);
  };

  let recorder = null;
  let chunks = [];
  let rafId = 0;
  let active = false;
  let label = '';
  let splitRatio = null;
  let intervalMs = 0;
  let lastCopy = 0;
  let startedAt = 0;
  let frameCount = 0;
  let recordCanvas = null;
  let ctx = null;
  let selectedMime = 'video/webm';

  function pickMimeType() {
    for (const mime of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return 'video/webm';
  }

  function findWebGLCanvas() {
    const canvases = [...document.querySelectorAll('canvas')].filter((c) => c !== recordCanvas && c.width > 0 && c.height > 0);
    return canvases[0] ?? null;
  }

  function drawFrame() {
    if (!active) return;
    const now = performance.now();
    if (now - lastCopy < intervalMs - 3) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }
    lastCopy = now;
    const src = findWebGLCanvas();
    if (src && ctx && recordCanvas) {
      ctx.fillStyle = '#12151c';
      ctx.fillRect(0, 0, recordCanvas.width, recordCanvas.height);
      try {
        ctx.drawImage(src, 0, 0, recordCanvas.width, recordCanvas.height);
      } catch (error) {
        if (fixedFps) throw error;
        // Ignore transient resize frame
      }
      if (splitRatio) {
        const x = Math.round(recordCanvas.width * splitRatio);
        ctx.fillStyle = 'rgba(20, 22, 28, 0.85)';
        ctx.fillRect(x - 1, 0, 3, recordCanvas.height);
      }
      if (label) {
        ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
        const metrics = ctx.measureText(label);
        const padX = 12;
        const boxW = Math.min(recordCanvas.width - 24, Math.ceil(metrics.width) + padX * 2);
        ctx.fillStyle = 'rgba(15, 19, 28, 0.74)';
        ctx.fillRect(12, 12, boxW, 30);
        ctx.strokeStyle = 'rgba(229, 192, 123, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(12.5, 12.5, boxW - 1, 29);
        ctx.fillStyle = '#f8f2e6';
        ctx.fillText(label, 12 + padX, 32);
      }
      frameCount += 1;
    }
    if (!fixedFps) rafId = requestAnimationFrame(drawFrame);
  }

  window.__djinnsRecorder = {
    fixedFps,
    async capture() {
      const before = frameCount;
      drawFrame();
      if (frameCount !== before + 1) throw new Error('Rendu du showroom manquant.');
      await window.__writeFrame(recordCanvas.toDataURL('image/jpeg', 0.96).split(',')[1]);
    },
    start(initialLabel = '', options = {}) {
      if (active) throw new Error('Recorder already active');
      const w = options.width || window.innerWidth || 1280;
      const h = options.height || window.innerHeight || 720;
      recordCanvas = document.createElement('canvas');
      recordCanvas.width = w;
      recordCanvas.height = h;
      ctx = recordCanvas.getContext('2d');
      label = initialLabel;
      splitRatio = options.splitRatio ?? null;
      intervalMs = options.limitFps ? 1000 / options.limitFps : 0;
      lastCopy = -Infinity;
      chunks = [];
      frameCount = 0;
      startedAt = performance.now();
      if (fixedFps) {
        intervalMs = 0;
        active = true;
        return;
      }
      selectedMime = pickMimeType();
      const stream = recordCanvas.captureStream(30);
      recorder = new MediaRecorder(stream, {
        mimeType: selectedMime,
        videoBitsPerSecond: options.videoBitsPerSecond || 2_400_000,
      });
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      active = true;
      recorder.start(250);
      drawFrame();
    },

    setLabel(nextLabel) {
      label = nextLabel;
    },

    isActive() {
      return active;
    },

    async stop() {
      if (fixedFps && active) {
        active = false;
        return { frames: frameCount, fixed: true };
      }
      if (!active || !recorder) return null;
      active = false;
      cancelAnimationFrame(rafId);
      const durationMs = Math.round(performance.now() - startedAt);
      const blob = await new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: selectedMime }));
        if (recorder.state !== 'inactive') recorder.stop();
        else resolve(new Blob(chunks, { type: selectedMime }));
      });
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const comma = result.indexOf(',');
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(reader.error || new Error('FileReader error'));
        reader.readAsDataURL(blob);
      });
      recorder = null;
      chunks = [];
      return {
        base64,
        mimeType: selectedMime,
        bytes: blob.size,
        durationMs,
        frames: frameCount,
      };
    },
  };
};

async function saveRecordedVideo(outputDir, fileName, payload, report, encoder) {
  const fullPath = path.join(outputDir, fileName);
  let bytes, timing;
  if (payload?.fixed) {
    if (!encoder) throw new Error('Séquence vide : ' + fileName);
    const result = await encoder.finish();
    if (result.frames !== payload.frames) throw new Error('Nombre de rendus incorrect : ' + fileName);
    ({ bytes, timing } = result);
  } else {
    if (!payload?.base64) throw new Error('Enregistrement absent : ' + fileName);
    const buffer = Buffer.from(payload.base64, 'base64');
    await writeFile(fullPath, buffer);
    bytes = buffer.length;
    timing = measureWebmTiming(buffer);
  }
  const entry = {
    file: fileName, path: fullPath, bytes, sizeMB: Number((bytes / 1048576).toFixed(2)),
    durationMs: timing.durationMs ?? payload.durationMs, frames: timing.frameCount,
    submittedFrames: payload.frames, timing, mimeType: payload.mimeType ?? 'video/webm;codecs=vp9',
  };
  report.videos.push(entry);
  console.log(`  [VIDEO] ${fileName} (${entry.frames} images, ${timing.averageFps.toFixed(2)} fps, écart max ${timing.maxGapMs} ms)`);
  return entry;
}

async function saveScreenshot(page, outputDir, fileName, report) {
  if (report.capture === 'benchmark') return;
  const fullPath = path.join(outputDir, fileName);
  const buffer = await page.screenshot({ path: fullPath, type: 'png' });
  const entry = { file: fileName, path: fullPath, bytes: buffer.length };
  report.images.push(entry);
  console.log(`  [PNG]   ${fileName} (${Math.round(buffer.length / 1024)} Ko)`);
  return entry;
}

function attachPageTelemetry(page, report) {
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      report.consoleErrors.push(text);
      console.error(`  [CONSOLE ERROR] ${text}`);
    } else if (msg.type() === 'warning') {
      report.consoleWarnings.push(text);
    }
  });
  page.on('pageerror', (error) => {
    const text = String(error?.stack || error);
    report.pageErrors.push(text);
    console.error(`  [PAGE ERROR] ${text}`);
  });
  page.on('requestfailed', (request) => {
    const text = `${request.method()} ${request.url()} — ${request.failure()?.errorText || 'failed'}`;
    report.httpErrors.push(text);
    console.error(`  [REQ FAILED] ${text}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      const text = `HTTP ${response.status()} ${response.url()}`;
      report.httpErrors.push(text);
      console.error(`  [HTTP ERROR] ${text}`);
    }
  });
}

async function runShowroom(browser, baseUrl, options, report) {
  console.log(`\n=== Mode SHOWROOM (${options.actors.join(', ')}) ===`);
  const context = await browser.newContext({ viewport: { width: options.width, height: options.height } });
  const page = await context.newPage();
  const fixed = options.capture === 'deterministic';
  await page.addInitScript(INIT_RECORDER_SCRIPT, fixed ? FPS : 0);
  let encoder;
  let fileName;
  if (fixed) await page.exposeFunction('__writeFrame', async data => {
    encoder ??= createEncoder(path.join(options.out, fileName));
    await encoder.write(Buffer.from(data, 'base64'));
  });
  attachPageTelemetry(page, report);

  try {
    await page.goto(`${baseUrl}/__showroom.html`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForFunction(() => Boolean(window.__showroom), { timeout: 20_000 });

    const inventory = await page.evaluate((actors) => window.__showroom.load(actors), options.actors);
    report.showroomModels = inventory;
    for (const item of inventory) {
      console.log(
        `  [GLB]   ${item.id}: ${item.clips.length} clips, ${item.skinnedMeshCount} SkinnedMesh, ${item.boneCount} os, hauteur=${item.bounds.height}m (minY=${item.bounds.minY}m)`,
      );
    }

    if (options.animator) {
      fileName = 'showroom-animator.webm';
      const { video, states } = await page.evaluate(() => window.__showroom.recordAnimator());
      report.animatorStates = states;
      await saveRecordedVideo(options.out, fileName, video, report, encoder);
      encoder = undefined;
    }
    await page.evaluate(() => window.__showroom.renderLineup('front'));
    await page.waitForTimeout(80);
    await saveScreenshot(page, options.out, 'showroom-lineup-front.png', report);

    await page.evaluate(() => window.__showroom.renderLineup('back'));
    await page.waitForTimeout(80);
    await saveScreenshot(page, options.out, 'showroom-lineup-back.png', report);

    const closeups = [
      { target: 'cassim', file: 'showroom-closeup-cassim.png', required: ['cassim'] },
      { target: 'mahdi', file: 'showroom-closeup-mahdi.png', required: ['mahdi'] },
      { target: 'enemies', file: 'showroom-closeup-enemies.png', required: ['leader', 'axe'] },
      { target: 'camel', file: 'showroom-closeup-camel.png', required: ['camel'] },
    ];
    for (const shot of closeups) {
      if (!shot.required.some((id) => options.actors.includes(id))) continue;
      const rendered = await page.evaluate((target) => window.__showroom.renderCloseup(target), shot.target);
      if (rendered) {
        await page.waitForTimeout(80);
        await saveScreenshot(page, options.out, shot.file, report);
      }
    }

    const renderedFaces = await page.evaluate(() => window.__showroom.renderFacesShowcase());
    if (renderedFaces) {
      await page.waitForTimeout(80);
      await saveScreenshot(page, options.out, 'showroom-closeup-faces.png', report);
    }

    const renderedMounted = await page.evaluate(() => window.__showroom.renderMountedShowcase());
    if (renderedMounted) {
      await page.waitForTimeout(80);
      await saveScreenshot(page, options.out, 'showroom-closeup-mounted.png', report);
    }

    if (existsSync(path.join(PROJECT_ROOT, 'sources/3d/mahdi-scimitar.glb'))) {
      const renderedWeapons = await page.evaluate(() => window.__showroom.renderWeaponsShowcase());
      if (renderedWeapons) {
        await page.waitForTimeout(80);
        await saveScreenshot(page, options.out, 'showroom-closeup-weapons.png', report);
      }
    }

    fileName = 'showroom-motion.webm';
    const motion = await page.evaluate(
      ({ actors, clips }) => window.__showroom.recordMotionShowcase(actors, clips),
      { actors: options.actors, clips: options.clips },
    );
    if (motion?.video) {
      report.showroomRecordedClips = motion.recordedClips;
      await saveRecordedVideo(options.out, fileName, motion.video, report, encoder);
      encoder = undefined;
    }
  } finally {
    encoder?.abort();
    await context.close();
  }
}

async function installCollisionMonitor(page, hasDesertColliders) {
  await page.evaluate(async (loadCollidersModule) => {
    const FALLBACK_ROCKS = [
      { id: 'cover-main', x: 3.8, z: -12.5, rx: 1.85, rz: 1.8, yaw: 0.32 },
      { id: 'cover-side-1', x: 4.42, z: -13.1, rx: 1.2, rz: 1.05, yaw: -0.57 },
      { id: 'cover-side-2', x: 5.26, z: -11.9, rx: 0.9, rz: 1.1, yaw: 1.14 },
      { id: 'shade-main', x: 6.4, z: -5.15, rx: 2.35, rz: 1.54, yaw: -0.34 },
      { id: 'shade-side', x: 7.1, z: -6.9, rx: 1.52, rz: 1.58, yaw: 0.56 },
    ];

    let colliders = FALLBACK_ROCKS;
    let source = 'fallback-BalaCinematicProps';
    if (loadCollidersModule) {
      try {
        const mod = await import('/src/core/exploration/desertColliders.ts');
        const exported = mod.desertRockColliders || mod.rockColliders || mod.BALA_ROCK_COLLIDERS || mod.default;
        if (Array.isArray(exported) && exported.length > 0) {
          colliders = exported.map((c, idx) => ({
            id: c.id || `rock-${idx}`,
            x: c.x ?? c.center?.x ?? 0,
            z: c.z ?? c.center?.z ?? 0,
            rx: c.rx ?? c.radiusX ?? c.radius ?? 1,
            rz: c.rz ?? c.radiusZ ?? c.radius ?? 1,
            yaw: c.yaw ?? c.rotation ?? 0,
          }));
          source = 'src/core/exploration/desertColliders.ts';
        }
      } catch {
        // Fallback to BalaCinematicProps rock bounds
      }
    }

    const ACTOR_RADIUS = 0.28;
    const worstByKey = new Map();
    let sampleCount = 0;

    function signedClearance(px, pz, rock) {
      const dx = px - rock.x;
      const dz = pz - rock.z;
      const cos = Math.cos(-rock.yaw);
      const sin = Math.sin(-rock.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const norm = Math.hypot(lx / Math.max(0.05, rock.rx), lz / Math.max(0.05, rock.rz));
      const approxRadius = Math.min(rock.rx, rock.rz);
      return (norm - 1) * approxRadius - ACTOR_RADIUS;
    }

    const timer = window.setInterval(() => {
      const ds = window.__djinnsDesertScene;
      const viewport = document.querySelector('main.game-viewport');
      if (!ds || !viewport) return;
      const phase = viewport.getAttribute('data-phase') || 'unknown';
      const beat = viewport.getAttribute('data-beat') || '';
      const actors = [
        ['cassim', ds.cassim],
        ['mahdi', ds.mahdi],
        ['al-ras-leader', ds.enemies?.[0]],
        ['al-ras-axe', ds.enemies?.[1]],
      ];
      sampleCount += 1;

      for (const [actorId, actor] of actors) {
        if (!actor?.root?.visible) continue;
        const pos = actor.root.position;
        if (!pos) continue;
        for (const rock of colliders) {
          const clearance = signedClearance(pos.x, pos.z, rock);
          if (clearance < 0.35) {
            const key = `${phase}:${beat}:${actorId}:${rock.id}`;
            const prev = worstByKey.get(key);
            if (!prev || clearance < prev.signedClearanceM) {
              worstByKey.set(key, {
                phase,
                beat,
                actor: actorId,
                colliderId: rock.id,
                actorPos: [Number(pos.x.toFixed(2)), Number(pos.y.toFixed(2)), Number(pos.z.toFixed(2))],
                signedClearanceM: Number(clearance.toFixed(3)),
                severity: clearance < 0 ? 'collision' : 'near-miss',
              });
            }
          }
        }
      }
    }, 33);

    window.__djinnsCollisionMonitor = {
      stop() {
        window.clearInterval(timer);
        const all = [...worstByKey.values()].sort((a, b) => a.signedClearanceM - b.signedClearanceM);
        return {
          source,
          sampleCount,
          penetrations: all.filter((e) => e.severity === 'collision'),
          nearMisses: all.filter((e) => e.severity === 'near-miss'),
        };
      },
    };
  }, hasDesertColliders);
}

async function runPlaythrough(browser, baseUrl, options, report) {
  const targetSequences = new Set(options.sequences ?? ALL_SEQUENCES);
  console.log(`\n=== Mode PLAYTHROUGH (${[...targetSequences].join(', ')}) ===`);

  const context = await browser.newContext({ viewport: { width: options.width, height: options.height } });
  const page = await context.newPage();
  const fixed = options.capture === 'deterministic';
  const benchmark = options.capture === 'benchmark';
  if (!benchmark) await page.addInitScript(INIT_RECORDER_SCRIPT, fixed ? FPS : 0);
  attachPageTelemetry(page, report);
  let encoder;

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const newGameBtn = page.getByRole('button', { name: /Nouvelle Partie/i });
    await newGameBtn.waitFor({ state: 'visible', timeout: 20_000 });
    await saveScreenshot(page, options.out, 'playthrough-title.png', report);

    const step = fixed ? await installFrameClock(page) : null;
    const cdp = fixed ? await context.newCDPSession(page) : null;
    // Optional direct jump on TitleScreen (Phase 5.2+) when targeting a single non-opening sequence
    if (targetSequences.size === 1 && targetSequences.has('battle')) {
      const battleBtn = page.getByRole('button', { name: /Combat/i });
      if (await battleBtn.count() > 0 && await battleBtn.first().isVisible()) {
        await battleBtn.first().click();
      } else {
        await newGameBtn.click();
      }
    } else if (targetSequences.size === 1 && targetSequences.has('exploration-menu')) {
      const exploreBtn = page.getByRole('button', { name: /Exploration/i });
      if (await exploreBtn.count() > 0 && await exploreBtn.first().isVisible()) {
        await exploreBtn.first().click();
      } else {
        await newGameBtn.click();
      }
    } else {
      await newGameBtn.click();
    }

    await page.locator('main.game-viewport[data-scene-status="ready"]').waitFor({ state: 'visible', timeout: 35_000 });
    const hasDesertColliders = existsSync(path.join(PROJECT_ROOT, 'src/core/exploration/desertColliders.ts'));
    if (!options.preview) await installCollisionMonitor(page, hasDesertColliders);

    if (benchmark) await page.evaluate(startFrameMonitor);
    let activeSeq = null;
    let beatIndex = 0;
    let lastBeatKey = '';
    const completedSequences = new Set();
    let battlePreviewCaptured = false;
    let battleActionCaptured = false;
    let abilityName;
    let abilityCaptured = false;
    let explorationTested = false;
    let lookoutReleased = false;
    const maxPlaythroughMs = 210_000;
    const startedMs = Date.now();
    let phase;
    let ticks = 0;
    let sequenceFrames = 0;
    const elapsed = () => fixed ? ticks * 1000 / FPS : Date.now() - startedMs;

    async function wait(ms) {
      if (!fixed) return page.waitForTimeout(ms);
      const count = Math.ceil(ms * FPS / 1000);
      for (let i = 0; i < count; i++) {
        const nextPhase = await step();
        ticks++;
        if (activeSeq) {
          await captureViewport(cdp, encoder);
          sequenceFrames++;
        }
        if (phase !== nextPhase) break;
      }
    }

    async function switchSequenceVideo(nextSeq, initialLabel) {
      if (benchmark) {
        if (nextSeq) completedSequences.add(nextSeq);
        return;
      }
      if (activeSeq === nextSeq) return;
      if (activeSeq) {
        const video = fixed ? { fixed: true, frames: sequenceFrames }
          : await page.evaluate(() => window.__djinnsRecorder.stop());
        await saveRecordedVideo(options.out, `${activeSeq}.webm`, video, report, encoder);
        encoder = undefined;
        completedSequences.add(activeSeq);
      }
      activeSeq = nextSeq;
      if (activeSeq && targetSequences.has(activeSeq)) {
        if (fixed) {
          encoder = createEncoder(path.join(options.out, activeSeq + '.webm'));
          sequenceFrames = 0;
        } else await page.evaluate((lbl) => window.__djinnsRecorder.start(lbl), initialLabel);
      } else {
        activeSeq = null;
      }
    }

    while (elapsed() < maxPlaythroughMs) {
      const state = await page.evaluate(() => {
        const vp = document.querySelector('main.game-viewport');
        if (!vp) return null;
        return {
          phase: vp.getAttribute('data-phase') || '',
          beat: vp.getAttribute('data-beat') || '',
          status: vp.getAttribute('data-scene-status') || '',
        };
      });
      if (!state || state.status === 'error') {
        throw new Error(`Scène en état invalide pendant le playthrough : ${JSON.stringify(state)}`);
      }

      phase = state.phase;
      const elapsedSec = (elapsed() / 1000).toFixed(1);

      if (state.phase === 'complete') {
        await switchSequenceVideo(null, '');
        await saveScreenshot(page, options.out, 'scene12-complete.png', report);
        break;
      }

      if (state.phase === 'intro') {
        await switchSequenceVideo('exploration-menu', 'Arrivée');
        if (!lookoutReleased) {
          await wait(2000);
          await saveScreenshot(page, options.out, 'lookout.png', report);
          await page.mouse.move(110, 125);
          lookoutReleased = true;
        }
        await wait(100);
        continue;
      }

      if (state.phase === 'exploration') {
        await switchSequenceVideo('exploration-menu', `Exploration & Menus · t=${elapsedSec}s`);
        if (activeSeq && !fixed) {
          await page.evaluate((lbl) => window.__djinnsRecorder.setLabel(lbl), `Exploration · t=${elapsedSec}s`);
        }
        if (!explorationTested) {
          explorationTested = true;
          if (lookoutReleased) {
            await wait(300);
            await saveScreenshot(page, options.out, 'lookout-idle.png', report);
          }
          await page.keyboard.down('KeyW');
          await wait(900);
          await saveScreenshot(page, options.out, 'exploration-walk.png', report);
          await page.keyboard.up('KeyW');

          await page.keyboard.press('Tab');
          await wait(400);
          await saveScreenshot(page, options.out, 'menu-principal.png', report);
          const soulLinkTab = page.getByRole('button', { name: /Lien d.âme/i });
          if (await soulLinkTab.count() > 0 && await soulLinkTab.first().isVisible()) {
            await soulLinkTab.first().click();
            await wait(350);
            await saveScreenshot(page, options.out, 'menu-soul-link.png', report);
            await page.keyboard.press('Escape');
            await wait(200);
          }
          await page.keyboard.press('Escape');
          await wait(250);
          if (targetSequences.size === 1 && targetSequences.has('exploration-menu')) {
            await switchSequenceVideo(null, '');
            break;
          }
        }
        // Advance along the canyon path toward the lay-by trigger
        await page.keyboard.down('KeyW');
        await wait(600);
        await page.keyboard.up('KeyW');
        continue;
      }

      if (state.phase === 'cinematic' || state.phase === 'aftermath') {
        const seqName = state.phase === 'cinematic' ? 'scene11' : 'scene12';
        if (seqName === 'scene11' && !targetSequences.has('scene11') && !targetSequences.has('battle') && !targetSequences.has('scene12')) {
          break;
        }
        await switchSequenceVideo(seqName, `${seqName} · ${state.beat}`);
        if (activeSeq && !fixed) {
          await page.evaluate((lbl) => window.__djinnsRecorder.setLabel(lbl), `${seqName} · ${state.beat} · t=${elapsedSec}s`);
        }

        const beatKey = `${seqName}:${state.beat}`;
        if (beatKey !== lastBeatKey && state.beat) {
          lastBeatKey = beatKey;
          beatIndex += 1;
          if (targetSequences.has(seqName)) {
            await wait(300);
            const padded = String(beatIndex).padStart(2, '0');
            await saveScreenshot(page, options.out, `${seqName}-${padded}-${state.beat}.png`, report);
          }
        }

        const advanceBtn = page.locator('.opening-dialogue-advance[aria-disabled="false"]');
        if (await advanceBtn.count() > 0 && await advanceBtn.first().isVisible()) {
          await wait(220);
          await advanceBtn.first().click();
        } else {
          await wait(180);
        }
        continue;
      }

      if (state.phase === 'battle') {
        if (!targetSequences.has('battle') && !targetSequences.has('scene12')) {
          await switchSequenceVideo(null, '');
          break;
        }
        await switchSequenceVideo('battle', `Combat · t=${elapsedSec}s`);
        if (activeSeq && !fixed) {
          await page.evaluate((lbl) => window.__djinnsRecorder.setLabel(lbl), `Combat Focus Time Battle · t=${elapsedSec}s`);
        }

        const victoryBtn = page.locator('.battle-result button', { hasText: /Continuer/i });
        if (await victoryBtn.count() > 0 && await victoryBtn.first().isVisible()) {
          if (targetSequences.has('battle')) {
            await saveScreenshot(page, options.out, 'battle-victory.png', report);
          }
          if (!targetSequences.has('scene12')) {
            await switchSequenceVideo(null, '');
            break;
          }
          await victoryBtn.first().click();
          await wait(600);
          continue;
        }

        const retryBtn = page.locator('.battle-result button', { hasText: /Réessayer/i });
        if (await retryBtn.count() > 0 && await retryBtn.first().isVisible()) {
          await retryBtn.first().click();
          await wait(600);
          continue;
        }

        if (abilityName && !abilityCaptured && await page.locator('.battle-action strong').filter({ hasText: abilityName }).isVisible()) {
          await wait(240);
          const banner = page.locator('.battle-action strong');
          const fits = await banner.evaluate(el => el.scrollWidth <= el.clientWidth &&
            getComputedStyle(el, '::before').backgroundImage !== 'none');
          if (!fits) throw new Error('Missing action artwork or clipped ability title');
          await saveScreenshot(page, options.out, 'battle-ability.png', report);
          abilityCaptured = true;
        }

        const attackBtn = page.locator('button[data-battle-command="attack"]');
        if (await attackBtn.count() > 0 && await attackBtn.first().isVisible()) {
          if (!battlePreviewCaptured && targetSequences.has('battle')) {
            battlePreviewCaptured = true;
            await wait(600);
            const readTarget = async () => {
              if (!await page.locator('.battle-sight').isVisible()) throw new Error('Missing battle sight');
              return page.locator('.battle-target strong').textContent({ timeout: 2000 });
            };
            const initialTarget = await readTarget();
            await saveScreenshot(page, options.out, 'battle-command.png', report);
            await page.keyboard.press('ArrowRight');
            await wait(550);
            const chosenTarget = await readTarget();
            if (chosenTarget === initialTarget) throw new Error('Command target did not change');
            await saveScreenshot(page, options.out, 'battle-command-next.png', report);
            await page.keyboard.press('s');
            await page.keyboard.press('Enter');
            await page.keyboard.press('Space');
            if (!await page.locator('.battle-option').isVisible()) throw new Error('Unexpected ability confirmation');
            await wait(450);
            await saveScreenshot(page, options.out, 'battle-focus-preview.png', report);
            await page.keyboard.press('e');
            await wait(450);
            abilityName = await page.locator('.battle-chosen strong').textContent({ timeout: 2000 });
            await saveScreenshot(page, options.out, 'battle-target.png', report);
            if (await readTarget() !== chosenTarget) throw new Error('Ability lost the command target');
            await page.keyboard.press('ArrowRight');
            await wait(550);
            if (await readTarget() !== initialTarget) {
              throw new Error('Target did not change');
            }
            await saveScreenshot(page, options.out, 'battle-target-next.png', report);
            await page.keyboard.press('Escape');
            await wait(200);
            if (!await page.locator('.battle-option').isVisible()) throw new Error('Back did not restore the ability');
            await page.keyboard.press('e');
            await wait(350);
            await page.keyboard.press('e');
            await wait(300);
            continue;
          }
          const verifyAttack = !battleActionCaptured && targetSequences.has('battle');
          const attackTarget = verifyAttack ? await page.locator('.battle-target strong').textContent({ timeout: 2000 }) : null;
          await attackBtn.first().click();
          await wait(450);
          if (verifyAttack) {
            if (await page.locator('.battle-target[data-resolving] strong').textContent({ timeout: 2000 }) !== attackTarget) {
              throw new Error('Direct attack did not hit the displayed target');
            }
            battleActionCaptured = true;
            await saveScreenshot(page, options.out, 'battle-action.png', report);
          }
        } else {
          await wait(220);
        }
        continue;
      }

      await wait(200);
    }

    if (activeSeq) {
      await switchSequenceVideo(null, '');
    }

    if (benchmark) {
      const { intervals, renderer, slowFrames } = await page.evaluate(() => window.__frameMonitor());
      report.benchmark = { renderer, phases: measureFrameIntervals(intervals), slowFrames };
    }
    report.playthroughSequences = [...completedSequences];
    if (elapsed() >= maxPlaythroughMs) throw new Error('Délai du parcours dépassé.');
    for (const name of targetSequences) {
      if (!completedSequences.has(name)) throw new Error('Séquence non enregistrée : ' + name);
    }
    report.rockCollisions = await page.evaluate(() => window.__djinnsCollisionMonitor?.stop() ?? null);
    if (report.rockCollisions) {
      console.log(
        `  [COLLISIONS] source=${report.rockCollisions.source}, samples=${report.rockCollisions.sampleCount}, collisions=${report.rockCollisions.penetrations.length}, nearMisses(<0.35m)=${report.rockCollisions.nearMisses.length}`,
      );
      for (const hit of report.rockCollisions.penetrations) {
        console.log(
          `    ! COLLISION ${hit.phase}/${hit.beat} ${hit.actor} vs ${hit.colliderId} (clearance=${hit.signedClearanceM}m, pos=${hit.actorPos.join(',')})`,
        );
      }
    }
  } finally {
    encoder?.abort();
    await context.close();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const executablePath = findBrowserExecutable();
  await mkdir(options.out, { recursive: true });

  const report = {
    mode: options.mode,
    capture: options.capture,
    preview: Boolean(options.preview),
    outputDir: options.out,
    timestamp: new Date().toISOString(),
    browser: executablePath,
    viewport: { width: options.width, height: options.height },
    images: [],
    videos: [],
    showroomModels: [],
    showroomRecordedClips: [],
    playthroughSequences: [],
    rockCollisions: null,
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    httpErrors: [],
    ok: false,
  };

  console.log(`Inspect-Visuals.mjs — mode=${options.mode}`);
  console.log(`Sortie : ${options.out}`);
  console.log(`Navigateur : ${executablePath}`);

  const freePort = await findFreePort();
  const viteServer = options.preview ? await preview({
    root: PROJECT_ROOT, logLevel: 'error',
    preview: { host: '127.0.0.1', port: freePort, strictPort: true },
  }) : await createServer({
    root: PROJECT_ROOT,
    logLevel: 'error',
    server: {
      host: '127.0.0.1',
      port: freePort,
      strictPort: true,
    },
    plugins: [createInspectVitePlugin()],
  });

  let browser = null;
  try {
    if (!options.preview) await viteServer.listen();
    const address = viteServer.httpServer?.address();
    const port = typeof address === 'object' && address ? address.port : 5173;
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`Vite local : ${baseUrl}`);

    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: [
        '--use-angle=d3d11',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    });

    if (options.mode === 'showroom' || options.mode === 'all') {
      await runShowroom(browser, baseUrl, options, report);
    }
    if (options.mode === 'playthrough' || options.mode === 'all') {
      await runPlaythrough(browser, baseUrl, options, report);
    }
  } catch (error) {
    report.failure = String(error);
    console.error(error);
  } finally {
    if (browser) await browser.close();
    await viteServer.close();
  }

  const collisionFail = options.failOnCollision && (report.rockCollisions?.penetrations?.length ?? 0) > 0;
  report.ok =
    report.consoleErrors.length === 0
    && report.pageErrors.length === 0
    && report.httpErrors.length === 0
    && !report.failure && !collisionFail;

  const reportPath = path.join(options.out, 'report.json');
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`\nRapport écrit : ${reportPath}`);
  console.log(
    `Bilan : ${report.images.length} PNG, ${report.videos.length} WebM, ${report.consoleErrors.length} consoleErrors, ${report.pageErrors.length} pageErrors, ${report.httpErrors.length} httpErrors`,
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('Échec Inspect-Visuals.mjs :', error);
  process.exit(1);
});
