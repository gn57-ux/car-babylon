import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { AppendSceneAsync } from "@babylonjs/core/Loading/sceneLoader";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import "@babylonjs/core/Loading/loadingScreen";
import "@babylonjs/core/Helpers/sceneHelpers";
import "@babylonjs/core/Materials/standardMaterial";
import "@babylonjs/core/Materials/PBR/pbrMaterial";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import "@babylonjs/loaders/glTF";

const canvas = document.getElementById("renderCanvas");
const loadingPanel = document.getElementById("loading");
const statusText = document.getElementById("statusText");
const engine = new Engine(canvas, true, {
    preserveDrawingBuffer: true,
    stencil: true,
    adaptToDeviceRatio: true,
});

const setStatus = (message, isError = false) => {
    statusText.textContent = message;
    statusText.classList.toggle("error", isError);
};

const createScene = async () => {
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.015, 0.02, 0.04, 1);
    scene.environmentIntensity = 1.25;
    scene.imageProcessingConfiguration.contrast = 1.12;
    scene.imageProcessingConfiguration.exposure = 1.08;
    scene.imageProcessingConfiguration.toneMappingEnabled = true;

    const environment = scene.createDefaultEnvironment({
        createGround: true,
        createSkybox: true,
        groundSize: 30,
        skyboxSize: 100,
        enableGroundShadow: true,
        groundShadowLevel: 0.35,
        toneMappingEnabled: true,
    });

    if (environment?.ground?.material) {
        environment.ground.material.alpha = 0.82;
    }

    const fillLight = new HemisphericLight(
        "softFill",
        new Vector3(0.2, 1, -0.3),
        scene,
    );
    fillLight.intensity = 0.55;
    fillLight.diffuse = new Color3(0.82, 0.88, 1);
    fillLight.groundColor = new Color3(0.08, 0.1, 0.16);

    try {
        setStatus("正在加载 TRELLIS 2 汽车模型…");
        const sceneMeshesBeforeLoad = new Set(scene.meshes);
        await AppendSceneAsync("/models/car.glb", scene);
        const carMeshes = new Set(
            scene.meshes.filter((mesh) => !sceneMeshesBeforeLoad.has(mesh)),
        );

        const camera = new ArcRotateCamera(
            "showcaseCamera",
            Math.PI / 2.7,
            Math.PI / 2.48,
            4,
            Vector3.Zero(),
            scene,
        );
        camera.attachControl(canvas, true);
        camera.wheelDeltaPercentage = 0.01;
        camera.pinchDeltaPercentage = 0.01;
        camera.panningSensibility = 0;

        const isVisibleCarMesh = (mesh) =>
            carMeshes.has(mesh)
            && mesh.isEnabled()
            && mesh.isVisible
            && mesh.getTotalVertices() > 0;

        // TRELLIS 模型的原点未必位于车底，先把最低点对齐到展台地面。
        const initialExtends = scene.getWorldExtends(isVisibleCarMesh);
        const groundOffset = -initialExtends.min.y + 0.015;
        carMeshes.forEach((mesh) => {
            if (!mesh.parent || !carMeshes.has(mesh.parent)) {
                mesh.position.y += groundOffset;
            }
        });
        carMeshes.forEach((mesh) => mesh.computeWorldMatrix(true));

        // 根据汽车本体的包围盒自动设置中心、距离和缩放边界。
        const worldExtends = scene.getWorldExtends(isVisibleCarMesh);
        const center = worldExtends.min.add(worldExtends.max).scale(0.5);
        const dimensions = worldExtends.max.subtract(worldExtends.min);
        const modelSize = Math.max(dimensions.x, dimensions.y, dimensions.z);

        camera.setTarget(new Vector3(center.x, center.y + dimensions.y * 0.08, center.z));
        camera.radius = modelSize * 1.55;
        camera.lowerRadiusLimit = modelSize * 0.75;
        camera.upperRadiusLimit = modelSize * 3.2;
        camera.lowerBetaLimit = 0.35;
        camera.upperBetaLimit = Math.PI / 2.05;

        // 停止操作两秒后自动恢复展台旋转。
        camera.useAutoRotationBehavior = true;
        camera.autoRotationBehavior.idleRotationSpeed = 0.16;
        camera.autoRotationBehavior.idleRotationWaitTime = 2000;
        camera.autoRotationBehavior.idleRotationSpinupTime = 1400;
        scene.activeCamera = camera;

        setStatus("模型加载完成 · Babylon.js 实时渲染");
        loadingPanel.classList.add("hidden");
    } catch (error) {
        console.error("汽车模型加载失败：", error);
        setStatus("模型加载失败，请检查 public/models/car.glb", true);
        loadingPanel.classList.add("error-state");
    }

    return scene;
};

createScene().then((scene) => {
    engine.runRenderLoop(() => scene.render());
});

window.addEventListener("resize", () => engine.resize());
