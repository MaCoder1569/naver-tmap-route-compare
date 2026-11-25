import { PROVIDER_COLORS } from "@/lib/config";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">네이버 × TMAP 경로 비교</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        출발지와 도착지를 입력하면 두 앱의 자동차 경로를 한 지도에서 비교합니다.
      </p>
      <ul className="flex gap-4 text-sm">
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: PROVIDER_COLORS.naver }} />
          네이버
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: PROVIDER_COLORS.tmap }} />
          TMAP
        </li>
      </ul>
      <p className="text-xs text-zinc-500">준비 중입니다. (API 기준 경로이며 앱 추천경로와 다를 수 있습니다)</p>
    </main>
  );
}
