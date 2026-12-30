import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, ScanLine } from "lucide-react";

import { normalizeCode, validCode } from "../../lib/connectionCode";
import { safeQRDimensions } from "../../lib/qrDimensions";

async function decode(source, width, height, limit) {
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, limit / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  function read() {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(pixels.data, pixels.width, pixels.height);
  }
  const result = read();
  if (!result) return null;
  const code = normalizeCode(result.data);
  if (!validCode(code)) throw new Error("invalid");
  // Hide the detected symbol and reject a second readable symbol.
  const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } = result.location;
  context.beginPath();
  for (const point of [topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner]) {
    context.lineTo(point.x, point.y);
  }
  context.fill();
  if (read()) throw new Error("multiple");
  return code;
}

const invalid = "Choose a single QR code containing only a valid Vaelith ID.";

export function CodeScanner({ onCode, disabled }) {
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState(false);
  const [status, setStatus] = useState("");
  const video = useRef(null);
  const input = useRef(null);
  const job = useRef(0);

  useEffect(() => () => { job.current++; }, []);

  const fill = useCallback(code => {
    onCode(code);
    setStatus("ID filled in. Review it before sending.");
  }, [onCode]);

  useEffect(() => {
    if (!scanning || disabled) return;
    const player = video.current;
    const loop = { timer: null, stopped: false };
    function stop() {
      loop.stopped = true;
      clearTimeout(loop.timer);
      player.srcObject?.getTracks().forEach(track => track.stop());
      player.srcObject = null;
    }
    function fail(message) {
      if (loop.stopped) return;
      stop();
      setScanning(false);
      setStatus(message);
    }
    async function scan() {
      if (loop.stopped) return;
      try {
        if (player.readyState >= 2) {
          const code = await decode(player, player.videoWidth, player.videoHeight, 640);
          if (loop.stopped) return;
          if (code) {
            stop();
            setScanning(false);
            fill(code);
            return;
          }
        }
        loop.timer = setTimeout(scan, 300);
      } catch {
        fail(invalid);
      }
    }
    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        if (loop.stopped) return stream.getTracks().forEach(track => track.stop());
        player.srcObject = stream;
        for (const track of stream.getVideoTracks()) {
          track.addEventListener("ended", () => fail("Camera disconnected. Import an image or type the ID."), { once: true });
        }
        await player.play();
        scan();
      } catch (error) {
        fail(error.name === "NotAllowedError" ? "Camera permission denied. Import an image or type the ID."
          : "Camera unavailable. Import an image or type the ID.");
      }
    }
    start();
    return stop;
  }, [scanning, disabled, fill]);

  async function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    onCode("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setStatus("Choose a PNG, JPEG or WebP up to 8 MB.");
      return;
    }
    const ticket = ++job.current;
    setReading(true);
    setStatus("Reading image…");
    let image;
    try {
      const bytes = await file.arrayBuffer();
      if (job.current !== ticket) return;
      if (!safeQRDimensions(bytes, file.type)) {
        setStatus(invalid + " Use a still image up to 24 megapixels.");
        return;
      }
      image = await createImageBitmap(file);
      if (job.current !== ticket) return;
      if (image.width * image.height > 24000000) {
        setStatus("Choose a smaller image, up to 24 megapixels.");
        return;
      }
      const code = await decode(image, image.width, image.height, 1200);
      if (job.current !== ticket) return;
      if (code) fill(code);
      else setStatus("No QR code found. Try a clearer image.");
    } catch {
      if (job.current === ticket) setStatus(invalid);
    } finally {
      image?.close();
      if (job.current === ticket) setReading(false);
    }
  }

  return <div className="cn-scanner">
    {scanning && <video ref={video} muted playsInline aria-label="Camera preview" />}
    <div className="connection-line">
      <button type="button" className="cn-button" disabled={disabled || reading} onClick={() => {
        setStatus("");
        if (!scanning) onCode("");
        setScanning(!scanning);
      }}><ScanLine size={20} />{scanning ? "Stop camera" : "Scan QR code"}</button>
      <button type="button" className="cn-button" disabled={disabled || reading || scanning}
        onClick={() => input.current.click()}><ImagePlus size={20} />Import QR image</button>
      <input type="file" hidden ref={input} accept="image/png,image/jpeg,image/webp" onChange={readFile} />
    </div>
    {status && <p role="status">{status}</p>}
  </div>;
}
