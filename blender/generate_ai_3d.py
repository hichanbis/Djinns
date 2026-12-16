import os
import shutil
import sys
from gradio_client import Client, handle_file


def generate_with_hunyuan(image_path: str, out_path: str) -> bool:
    try:
        print("Connecting to tencent/Hunyuan3D-2...")
        client = Client("tencent/Hunyuan3D-2")
        result = client.predict(
            caption=None,
            image=handle_file(image_path),
            mv_image_front=None,
            mv_image_back=None,
            mv_image_left=None,
            mv_image_right=None,
            steps=30,
            guidance_scale=5.5,
            seed=1234,
            octree_resolution=256,
            check_box_rembg=True,
            num_chunks=8000,
            randomize_seed=False,
            api_name="/generation_all",
        )
        # result[1] is the textured glb (or result[0] untextured)
        glb_path = result[1] or result[0]
        if glb_path and os.path.exists(glb_path):
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            shutil.copy2(glb_path, out_path)
            print(f"Hunyuan3D-2 saved GLB to {out_path}")
            return True
    except Exception as e:
        print(f"Hunyuan3D-2 failed: {e}")
    return False


def generate_with_trellis(image_path: str, out_path: str) -> bool:
    try:
        print("Connecting to trellis-community/TRELLIS...")
        client = Client("trellis-community/TRELLIS")
        client.predict(api_name="/start_session")
        pre = client.predict(
            image=handle_file(image_path),
            api_name="/preprocess_image",
        )
        pre_path = pre["path"] if isinstance(pre, dict) else pre
        result = client.predict(
            image=handle_file(pre_path),
            multiimages=[],
            seed=42,
            ss_guidance_strength=7.5,
            ss_sampling_steps=12,
            slat_guidance_strength=3.0,
            slat_sampling_steps=12,
            multiimage_algo="stochastic",
            mesh_simplify=0.95,
            texture_size=1024,
            api_name="/generate_and_extract_glb",
        )
        glb_path = result[2] or result[1]
        if glb_path and os.path.exists(glb_path):
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            shutil.copy2(glb_path, out_path)
            print(f"TRELLIS saved GLB to {out_path}")
            return True
    except Exception as e:
        print(f"TRELLIS failed: {e}")
    return False


if __name__ == "__main__":
    img = sys.argv[1]
    out = sys.argv[2]
    if not generate_with_hunyuan(img, out):
        if not generate_with_trellis(img, out):
            print("All free 3D spaces failed.")
            sys.exit(1)
