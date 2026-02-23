import { useState, useRef, useCallback } from 'react';
import Webcam from 'react-webcam';
import { Upload, Camera, CameraOff, RotateCcw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/shared/FileUpload';

interface ImageInputWithCameraProps {
    onFileSelect: (file: File) => void;
    accept?: Record<string, string[]>;
    maxSize?: number;
    className?: string;
    label?: string;
    description?: string;
}

type InputMode = 'upload' | 'camera';

export function ImageInputWithCamera({
    onFileSelect,
    accept = { 'image/*': ['.png', '.jpg', '.jpeg', '.webp'] },
    maxSize = 10 * 1024 * 1024,
    className,
    label = 'Upload Image',
    description = 'Drag and drop an image here, or click to select',
}: ImageInputWithCameraProps) {
    const [mode, setMode] = useState<InputMode>('upload');
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [capturedImage, setCapturedImage] = useState<string | null>(null);
    const [isCameraReady, setIsCameraReady] = useState(false);
    const webcamRef = useRef<Webcam>(null);

    // Convert data URL to File object
    const dataUrlToFile = useCallback((dataUrl: string, filename: string): File => {
        const arr = dataUrl.split(',');
        const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
            u8arr[n] = bstr.charCodeAt(n);
        }
        return new File([u8arr], filename, { type: mime });
    }, []);

    // Capture image from webcam
    const handleCapture = useCallback(() => {
        if (!webcamRef.current) return;
        const imageSrc = webcamRef.current.getScreenshot();
        if (imageSrc) {
            setCapturedImage(imageSrc);
            const file = dataUrlToFile(imageSrc, `camera_capture_${Date.now()}.jpg`);
            onFileSelect(file);
        }
    }, [dataUrlToFile, onFileSelect]);

    // Retake — clear captured image
    const handleRetake = useCallback(() => {
        setCapturedImage(null);
    }, []);

    // Switch mode
    const handleModeSwitch = useCallback((newMode: InputMode) => {
        setMode(newMode);
        setCameraError(null);
        setCapturedImage(null);
        setIsCameraReady(false);
    }, []);

    // Camera error handler
    const handleCameraError = useCallback((error: string | DOMException) => {
        let msg: string;
        if (typeof error === 'string') {
            msg = error;
        } else if (error.name === 'NotAllowedError') {
            msg = 'Camera permission denied. Please allow camera access in your browser settings and refresh the page.';
        } else if (error.name === 'NotFoundError') {
            msg = 'No camera found on this device.';
        } else if (error.name === 'NotReadableError') {
            msg = 'Camera is in use by another application. Close it and try again.';
        } else {
            msg = `Camera error: ${error.message}`;
        }
        setCameraError(msg);
    }, []);

    // Check if mediaDevices is available
    const isSecureContext = typeof window !== 'undefined' && (
        window.location.hostname === 'localhost' ||
        window.location.protocol === 'https:'
    );

    return (
        <div className={cn('space-y-3', className)}>
            {/* Mode Toggle */}
            <div className="flex rounded-lg border border-border/60 bg-muted/30 p-1 gap-1">
                <button
                    type="button"
                    onClick={() => handleModeSwitch('upload')}
                    className={cn(
                        'flex-1 flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-all duration-200',
                        mode === 'upload'
                            ? 'bg-background text-foreground shadow-sm border border-border/60'
                            : 'text-muted-foreground hover:text-foreground hover:bg-background/50'
                    )}
                >
                    <Upload className="h-4 w-4" />
                    Upload Image
                </button>
                <button
                    type="button"
                    onClick={() => handleModeSwitch('camera')}
                    className={cn(
                        'flex-1 flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-all duration-200',
                        mode === 'camera'
                            ? 'bg-background text-foreground shadow-sm border border-border/60'
                            : 'text-muted-foreground hover:text-foreground hover:bg-background/50'
                    )}
                >
                    <Camera className="h-4 w-4" />
                    Use Camera
                </button>
            </div>

            {/* Upload Mode */}
            {mode === 'upload' && (
                <div className="animate-fade-in">
                    <FileUpload
                        onFileSelect={onFileSelect}
                        accept={accept}
                        maxSize={maxSize}
                        label={label}
                        description={description}
                    />
                </div>
            )}

            {/* Camera Mode */}
            {mode === 'camera' && (
                <div className="animate-fade-in">
                    {!isSecureContext ? (
                        /* Insecure context warning */
                        <div className="rounded-xl border-2 border-dashed border-warning/40 bg-warning/5 p-8">
                            <div className="flex flex-col items-center gap-4 text-center">
                                <div className="rounded-full bg-warning/10 p-4">
                                    <AlertTriangle className="h-8 w-8 text-warning" />
                                </div>
                                <div>
                                    <p className="font-semibold text-foreground">Camera requires a secure connection</p>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        Please access the app via{' '}
                                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">http://localhost:5173</code>
                                        {' '}instead of{' '}
                                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">{window.location.host}</code>
                                    </p>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="mt-4"
                                        onClick={() => handleModeSwitch('upload')}
                                    >
                                        <Upload className="mr-2 h-4 w-4" />
                                        Switch to Upload
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ) : cameraError ? (
                        /* Camera error state */
                        <div className="rounded-xl border-2 border-dashed border-destructive/30 bg-destructive/5 p-8">
                            <div className="flex flex-col items-center gap-4 text-center">
                                <div className="rounded-full bg-destructive/10 p-4">
                                    <CameraOff className="h-8 w-8 text-destructive" />
                                </div>
                                <div>
                                    <p className="font-semibold text-foreground">{cameraError}</p>
                                    <div className="mt-4 flex gap-2 justify-center">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => { setCameraError(null); setIsCameraReady(false); }}
                                        >
                                            <RotateCcw className="mr-2 h-4 w-4" />
                                            Try Again
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => handleModeSwitch('upload')}
                                        >
                                            <Upload className="mr-2 h-4 w-4" />
                                            Switch to Upload
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : capturedImage ? (
                        /* Captured image preview */
                        <div className="space-y-3">
                            <div className="relative rounded-xl overflow-hidden border border-success/40 bg-black/5">
                                <img
                                    src={capturedImage}
                                    alt="Captured"
                                    className="w-full max-h-72 object-contain mx-auto"
                                />
                                <div className="absolute top-3 left-3">
                                    <div className="flex items-center gap-1.5 rounded-full bg-success/90 backdrop-blur-sm px-3 py-1.5 text-xs font-semibold text-white shadow">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Image Captured
                                    </div>
                                </div>
                            </div>
                            <Button
                                variant="outline"
                                className="w-full hover:bg-muted/50 transition-colors"
                                onClick={handleRetake}
                            >
                                <RotateCcw className="mr-2 h-4 w-4" />
                                Retake Photo
                            </Button>
                        </div>
                    ) : (
                        /* Live camera view */
                        <div className="space-y-3">
                            <div className="relative rounded-xl overflow-hidden border border-border/60 bg-black">
                                <Webcam
                                    ref={webcamRef}
                                    audio={false}
                                    screenshotFormat="image/jpeg"
                                    screenshotQuality={0.85}
                                    videoConstraints={{ facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }}
                                    onUserMedia={() => setIsCameraReady(true)}
                                    onUserMediaError={handleCameraError}
                                    className="w-full aspect-video object-contain"
                                    mirrored
                                />
                                {!isCameraReady && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/80">
                                        <div className="flex flex-col items-center gap-3 text-white/70">
                                            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
                                            <p className="text-sm">Initializing camera…</p>
                                        </div>
                                    </div>
                                )}
                                {isCameraReady && (
                                    <div className="absolute top-3 left-3">
                                        <div className="flex items-center gap-2 rounded-full bg-black/60 backdrop-blur-sm px-3 py-1.5 text-xs text-white">
                                            <span className="relative flex h-2 w-2">
                                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                                                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                                            </span>
                                            LIVE
                                        </div>
                                    </div>
                                )}
                            </div>
                            <Button
                                className="w-full group shadow-md shadow-primary/20 hover:shadow-primary/35 transition-all duration-300"
                                size="lg"
                                onClick={handleCapture}
                                disabled={!isCameraReady}
                            >
                                <Camera className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:scale-110" />
                                Capture Image
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
