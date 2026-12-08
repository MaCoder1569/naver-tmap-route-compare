"use client";
/**
 * CCTV 영상. HLS 는 Safari(iOS) 기본 재생, 나머지 브라우저는 hls.js 를 필요할 때만 불러온다.
 * 영상이 안 나오면 다시 시도 버튼을 보여 준다.
 */
import { useEffect, useRef, useState } from "react";
import { isPlayableUrl, mediaOf } from "@/lib/cctv/cctvView";
import type { Cctv } from "@/lib/shared/types";

export interface CctvPlayerProps {
  cctv: Cctv;
}

export default function CctvPlayer({ cctv }: CctvPlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const media = mediaOf(cctv);
  const playable = isPlayableUrl(cctv.streamUrl);

  useEffect(() => {
    const el = video.current;
    if (!el || media !== "hls" || !playable) return;
    let alive = true;
    let destroy: (() => void) | undefined;
    const fail = () => alive && setFailed("영상을 불러오지 못했어요.");
    if (el.canPlayType("application/vnd.apple.mpegurl")) {
      el.src = cctv.streamUrl;
    } else {
      import("hls.js")
        .then(({ default: Hls }) => {
          if (!alive) return;
          if (!Hls.isSupported()) return fail();
          const hls = new Hls({ lowLatencyMode: true });
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) fail();
          });
          hls.loadSource(cctv.streamUrl);
          hls.attachMedia(el);
          destroy = () => hls.destroy();
        })
        .catch(fail);
    }
    return () => {
      alive = false;
      destroy?.();
      el.removeAttribute("src");
      el.load?.();
    };
  }, [cctv.streamUrl, media, playable, attempt]);

  const box = "relative aspect-video w-full overflow-hidden rounded-xl bg-black";
  if (!playable) {
    return (
      <div className={`${box} flex items-center justify-center p-4 text-center text-sm text-white/80`}>
        이 CCTV 는 보안 연결(https) 영상이 없어 볼 수 없어요.
      </div>
    );
  }
  return (
    <div className={box}>
      {media === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- 외부 CCTV 정지 영상이라 next/image 최적화를 쓰지 않는다
        <img key={attempt} src={cctv.streamUrl} alt={`${cctv.name} CCTV`} className="h-full w-full object-contain" onError={() => setFailed("사진을 불러오지 못했어요.")} />
      ) : (
        <video
          key={`${cctv.id}:${attempt}`}
          ref={video}
          src={media === "video" ? cctv.streamUrl : undefined}
          className="h-full w-full object-contain"
          autoPlay
          muted
          playsInline
          controls={false}
          onError={() => setFailed("영상을 불러오지 못했어요.")}
          aria-label={`${cctv.name} CCTV 영상`}
        />
      )}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-sm text-white">
          <p>{failed}</p>
          <button
            type="button"
            onClick={() => {
              setFailed(null);
              setAttempt((n) => n + 1);
            }}
            className="rounded-full bg-white px-3 py-1 text-xs font-bold text-[#111827]"
          >
            다시 시도
          </button>
        </div>
      )}
    </div>
  );
}
