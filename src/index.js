import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { AppendSceneAsync } from "@babylonjs/core/Loading/sceneLoader";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";

import "@babylonjs/core/Loading/loadingScreen";
import "@babylonjs/core/Materials/standardMaterial";
import "@babylonjs/core/Materials/PBR/pbrMaterial";
import "@babylonjs/loaders/glTF";

const canvas = document.getElementById("renderCanvas");
const loadingPanel = document.getElementById("loading");
const statusText = document.getElementById("statusText");
const focusButton = document.getElementById("focusButton");
const viewModeText = document.getElementById("viewModeText");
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
    scene.clearColor = new Color4(0.003, 0.008, 0.02, 1);
    scene.imageProcessingConfiguration.contrast = 1.22;
    scene.imageProcessingConfiguration.exposure = 0.92;
    scene.imageProcessingConfiguration.toneMappingEnabled = true;
    scene.imageProcessingConfiguration.vignetteEnabled = true;
    scene.imageProcessingConfiguration.vignetteWeight = 1.6;
    scene.imageProcessingConfiguration.vignetteStretch = 0.22;
    scene.imageProcessingConfiguration.vignetteColor = new Color4(
        0.018,
        0.009,
        0.004,
        1,
    );

    const skyLight = new HemisphericLight(
        "skyFill",
        new Vector3(0, 1, 0),
        scene,
    );
    skyLight.intensity = 0.34;
    skyLight.diffuse = new Color3(0.58, 0.4, 0.25);
    skyLight.groundColor = new Color3(0.16, 0.07, 0.025);

    const sunLight = new DirectionalLight(
        "duskSun",
        new Vector3(-0.72, -0.62, 0.28),
        scene,
    );
    sunLight.intensity = 1.32;
    sunLight.diffuse = new Color3(1, 0.52, 0.22);
    sunLight.specular = new Color3(1, 0.7, 0.38);

    try {
        setStatus("正在加载 Blender 商业街景…");
        const meshesBeforeLoad = new Set(scene.meshes);
        const lightsBeforeLoad = new Set(scene.lights);
        await AppendSceneAsync("/models/commercial-street.glb", scene);

        // Blender 导出的太阳灯在 glTF 中强度换算差异较大，改由 Babylon 统一布光。
        scene.lights
            .filter((light) => !lightsBeforeLoad.has(light))
            .forEach((light) => light.dispose());

        const streetMeshes = new Set(
            scene.meshes.filter((mesh) => !meshesBeforeLoad.has(mesh)),
        );
        const isStreetMesh = (mesh) =>
            streetMeshes.has(mesh)
            && mesh.isEnabled()
            && mesh.isVisible
            && mesh.getTotalVertices() > 0;

        const worldExtends = scene.getWorldExtends(isStreetMesh);
        const center = worldExtends.min.add(worldExtends.max).scale(0.5);
        const dimensions = worldExtends.max.subtract(worldExtends.min);
        const sceneSize = Math.max(dimensions.x, dimensions.z);
        const carRoot = scene.getTransformNodeByName("Car_TRELLIS2")
            ?? scene.getMeshByName("Car_TRELLIS2");

        if (!carRoot) {
            throw new Error("未找到 Car_TRELLIS2 汽车节点");
        }

        const carBounds = carRoot.getHierarchyBoundingVectors(true);
        const carCenter = carBounds.min.add(carBounds.max).scale(0.5);
        const carDimensions = carBounds.max.subtract(carBounds.min);
        const carSize = Math.max(
            carDimensions.x,
            carDimensions.y,
            carDimensions.z,
        );
        const carTarget = carCenter.add(new Vector3(0, carDimensions.y * 0.08, 0));

        // 沿街布置暖色光域，模拟黄昏时亮起的商业街路灯。
        const streetLampColor = new Color3(1, 0.48, 0.16);
        const lampHeight = Math.max(dimensions.y * 0.36, 5.2);
        const lampXOffset = dimensions.x * 0.16;
        const lampZOffsets = [-0.38, -0.13, 0.13, 0.38];
        lampZOffsets.forEach((zRatio, index) => {
            [-1, 1].forEach((side) => {
                const lamp = new PointLight(
                    `warmStreetLamp_${side}_${index}`,
                    new Vector3(
                        center.x + lampXOffset * side,
                        worldExtends.min.y + lampHeight,
                        center.z + dimensions.z * zRatio,
                    ),
                    scene,
                );
                lamp.diffuse = streetLampColor;
                lamp.specular = new Color3(1, 0.62, 0.3);
                lamp.intensity = 1.45;
                lamp.range = Math.max(dimensions.x * 0.58, 26);
            });
        });

        // 两盏柔和聚光灯强化汽车轮廓，同时维持暖色黄昏氛围。
        const keyLight = new SpotLight(
            "carKeyLight",
            carCenter.add(new Vector3(-carSize * 1.4, carSize * 1.8, -carSize * 1.2)),
            new Vector3(1.4, -1.8, 1.2),
            Math.PI / 2.15,
            1.4,
            scene,
        );
        keyLight.intensity = 3.7;
        keyLight.diffuse = new Color3(1, 0.56, 0.26);
        keyLight.specular = new Color3(1, 0.72, 0.42);

        const rimLight = new SpotLight(
            "carRimLight",
            carCenter.add(new Vector3(carSize * 1.2, carSize * 1.25, carSize * 1.35)),
            new Vector3(-1.2, -1.25, -1.35),
            Math.PI / 2.3,
            1.6,
            scene,
        );
        rimLight.intensity = 1.35;
        rimLight.diffuse = new Color3(0.38, 0.48, 0.72);
        rimLight.specular = new Color3(0.52, 0.58, 0.78);

        const camera = new ArcRotateCamera(
            "streetCamera",
            -Math.PI / 2.65,
            1.1,
            carSize * 1.85,
            carTarget,
            scene,
        );
        camera.attachControl(canvas, true);
        camera.wheelDeltaPercentage = 0.012;
        camera.pinchDeltaPercentage = 0.01;
        camera.panningSensibility = 110;
        camera.lowerRadiusLimit = carSize * 0.95;
        camera.upperRadiusLimit = sceneSize * 1.7;
        camera.lowerBetaLimit = 0.38;
        camera.upperBetaLimit = Math.PI / 2.02;
        camera.inertia = 0.82;
        scene.activeCamera = camera;

        const pipeline = new DefaultRenderingPipeline(
            "duskCinematicPipeline",
            true,
            scene,
            [camera],
        );
        pipeline.fxaaEnabled = true;
        pipeline.samples = 2;
        pipeline.bloomEnabled = true;
        pipeline.bloomThreshold = 0.72;
        pipeline.bloomWeight = 0.2;
        pipeline.bloomKernel = 48;
        pipeline.bloomScale = 0.5;

        const streetTarget = new Vector3(
            center.x,
            center.y + dimensions.y * 0.12,
            center.z,
        );
        const focusedView = {
            target: carTarget,
            radius: carSize * 1.85,
            alpha: -Math.PI / 2.65,
            beta: 1.1,
        };
        const freeView = {
            target: streetTarget,
            radius: sceneSize * 0.82,
            alpha: 0,
            beta: 1.19,
        };
        let isCarFocused = true;
        let transition = null;
        let pointerIsDown = false;

        const animateToView = (view) => {
            transition = {
                fromTarget: camera.target.clone(),
                fromRadius: camera.radius,
                fromAlpha: camera.alpha,
                fromBeta: camera.beta,
                toTarget: view.target,
                toRadius: view.radius,
                toAlpha: view.alpha,
                toBeta: view.beta,
                elapsed: 0,
                duration: 0.9,
            };
        };

        const updateViewMode = () => {
            focusButton.classList.toggle("active", isCarFocused);
            focusButton.setAttribute("aria-pressed", String(isCarFocused));
            focusButton.querySelector(".button-label").textContent = isCarFocused
                ? "自由浏览"
                : "聚焦汽车";
            viewModeText.textContent = isCarFocused
                ? "汽车展示模式 · 镜头自动环绕"
                : "场景浏览模式 · 可自由旋转和平移";
        };

        focusButton.addEventListener("click", () => {
            isCarFocused = !isCarFocused;
            animateToView(isCarFocused ? focusedView : freeView);
            updateViewMode();
        });

        canvas.addEventListener("pointerdown", () => {
            pointerIsDown = true;
        });
        window.addEventListener("pointerup", () => {
            pointerIsDown = false;
        });

        scene.onBeforeRenderObservable.add(() => {
            const deltaSeconds = engine.getDeltaTime() / 1000;

            if (transition) {
                transition.elapsed += deltaSeconds;
                const progress = Math.min(
                    transition.elapsed / transition.duration,
                    1,
                );
                const eased = 1 - Math.pow(1 - progress, 3);
                camera.target = Vector3.Lerp(
                    transition.fromTarget,
                    transition.toTarget,
                    eased,
                );
                camera.radius = transition.fromRadius
                    + (transition.toRadius - transition.fromRadius) * eased;
                camera.alpha = transition.fromAlpha
                    + (transition.toAlpha - transition.fromAlpha) * eased;
                camera.beta = transition.fromBeta
                    + (transition.toBeta - transition.fromBeta) * eased;

                if (progress === 1) {
                    transition = null;
                }
            } else if (isCarFocused && !pointerIsDown) {
                camera.alpha += deltaSeconds * 0.075;
            }
        });

        updateViewMode();
        setStatus("汽车与商业街加载完成 · Blender × TRELLIS 2 × Babylon.js");
        loadingPanel.classList.add("hidden");
    } catch (error) {
        console.error("商业街场景加载失败：", error);
        setStatus("加载失败，请检查 commercial-street.glb", true);
        loadingPanel.classList.add("error-state");
    }

    return scene;
};

createScene().then((scene) => {
    engine.runRenderLoop(() => scene.render());
});

window.addEventListener("resize", () => engine.resize());
