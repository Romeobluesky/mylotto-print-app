import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import type { WinspotStatus } from '@shared/index';
import { ipc } from '@/ipc/client';

/** 저장할 사진 한 변 크기(px). 화면에는 작게 보이지만 고해상도 모니터를 고려해 넉넉하게 둔다 */
const SIZE = 256;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

/** 가운데를 정사각형으로 잘라 줄인 JPEG data URL */
async function toSquarePhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  try {
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff'; // 투명한 PNG 는 흰 배경으로
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    img.close();
  }
}

/** 상단 메뉴의 동그란 프로필 사진. 사진이 없으면 누르자마자 파일을 고르고, 있으면 바꾸기/삭제 메뉴를 연다 */
export function ProfilePhoto({ status, onChange }: { status: WinspotStatus; onChange: (s: WinspotStatus) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open && !error) return;
    const close = () => {
      setOpen(false);
      setError('');
    };
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, error]);

  const save = async (photo: string | null) => {
    const r = await ipc.winspotSetPhoto(photo);
    if (r.ok) onChange(r.data);
    else setError(r.error);
  };

  const handleFile = async (file: File | undefined) => {
    setOpen(false);
    setError('');
    if (!file) return;
    if (!ACCEPT.includes(file.type)) {
      setError('JPG, PNG, WEBP 사진만 등록할 수 있습니다.');
      return;
    }
    let photo: string;
    try {
      photo = await toSquarePhoto(file);
    } catch {
      setError('사진을 읽지 못했습니다. 다른 파일로 시도해 주세요.');
      return;
    }
    await save(photo);
  };

  const pick = () => {
    setError('');
    fileRef.current?.click();
  };

  const label = status.photo ? '프로필 사진 바꾸기 또는 삭제' : '프로필 사진 등록';
  const item =
    'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[13px] hover:bg-muted focus-visible:bg-muted focus-visible:outline-none';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={status.photo ? open : undefined}
        onClick={() => (status.photo ? setOpen((v) => !v) : pick())}
        className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-semibold ring-1 ring-border transition-shadow hover:ring-2 hover:ring-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {status.photo ? (
          <img src={status.photo} alt="" className="h-full w-full object-cover" />
        ) : status.userName ? (
          status.userName.slice(0, 1).toUpperCase()
        ) : (
          <ImagePlus className="h-4 w-4" aria-hidden />
        )}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT.join(',')}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // 같은 파일을 다시 골라도 동작하도록
          void handleFile(file);
        }}
      />
      {(open || error) && (
        <div className="absolute right-0 top-11 z-20 w-44 rounded-lg border bg-card p-1 shadow-lg shadow-black/40">
          {error && (
            <p role="alert" className="px-3 py-2 text-[13px] text-destructive">
              {error}
            </p>
          )}
          {open && (
            <>
              <button type="button" className={item} onClick={pick}>
                <ImagePlus className="h-4 w-4" aria-hidden />
                사진 바꾸기
              </button>
              <button
                type="button"
                className={item}
                onClick={() => {
                  setOpen(false);
                  void save(null);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                사진 삭제
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
