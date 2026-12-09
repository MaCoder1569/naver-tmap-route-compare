/**
 * 네이버 지도를 쓸 수 없을 때(키 없음, 도메인 미등록, 네트워크 차단) 쓰는 간이 지도.
 * 배경 지도 없이 경로·마커·팝업만 SVG/HTML 로 그린다. 이동·확대는 지원하지 않는다.
 */
import type { LngLat } from "@/lib/shared/types";
import { boundsOf, offsetPolyline, type MapAdapter, type MarkerOptions, type RouteStyle } from "./MapAdapter";

const SVG_NS = "http://www.w3.org/2000/svg";

/** 위도에 따른 경도 축소를 반영한 단순 투영. 화면 크기에 맞춰 경계를 채운다. */
export function makeProjection(bounds: [LngLat, LngLat], width: number, height: number, padding: number) {
  const [[minLng, minLat], [maxLng, maxLat]] = bounds;
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLng - minLng) * k, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  return ([lng, lat]: LngLat): [number, number] => [offX + (lng - minLng) * k * scale, offY + (maxLat - lat) * scale];
}

export class SvgMapAdapter implements MapAdapter {
  private readonly root: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private readonly layer: HTMLDivElement;
  private readonly routes = new Map<string, { path: LngLat[]; style: RouteStyle; el: SVGPolylineElement }>();
  private readonly markers = new Map<string, { position: LngLat; opts: MarkerOptions; el: HTMLDivElement }>();
  private popup: { position: LngLat; el: HTMLDivElement } | null = null;
  private view: { bounds: [LngLat, LngLat]; padding: number } | null = null;
  private readonly resize?: ResizeObserver;

  constructor(private readonly container: HTMLElement) {
    this.root = document.createElement("div");
    this.root.style.cssText = "position:absolute;inset:0;overflow:hidden;background:#eef2f5";
    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    this.layer = document.createElement("div");
    this.layer.style.cssText = "position:absolute;inset:0";
    this.root.append(this.svg, this.layer);
    container.appendChild(this.root);
    if (typeof ResizeObserver !== "undefined") {
      this.resize = new ResizeObserver(() => this.layout());
      this.resize.observe(container);
    }
  }

  private project(): ((p: LngLat) => [number, number]) | null {
    if (!this.view) return null;
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 360;
    return makeProjection(this.view.bounds, w, h, this.view.padding);
  }

  private layout(): void {
    const proj = this.project();
    if (!proj) return;
    for (const { path, style, el } of [...this.routes.values()].sort((a, b) => a.style.zIndex - b.style.zIndex)) {
      const pts = offsetPolyline(path.map(proj), style.offsetPx ?? 0);
      el.setAttribute("points", pts.map((p) => p.join(",")).join(" "));
      el.setAttribute("stroke", style.color);
      el.setAttribute("stroke-width", String(style.width));
      el.setAttribute("stroke-opacity", String(style.opacity));
      this.svg.appendChild(el); // zIndex 순서대로 다시 붙여 겹침 순서를 맞춘다
    }
    for (const { position, opts, el } of this.markers.values()) {
      const [x, y] = proj(position);
      el.style.left = `${x - opts.anchor[0]}px`;
      el.style.top = `${y - opts.anchor[1]}px`;
    }
    if (this.popup) {
      // 지도 밖으로 잘리지 않게: 위 공간이 모자라면 점 아래에, 좌우는 안쪽으로
      const [x, y] = proj(this.popup.position);
      const el = this.popup.el;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const cw = this.container.clientWidth || 360;
      const left = Math.min(Math.max(x - w / 2, 4), Math.max(cw - w - 4, 4));
      const top = y - 12 - h >= 4 ? y - 12 - h : y + 12;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    }
  }

  drawRoute(id: string, path: LngLat[], style: RouteStyle): void {
    let el = this.routes.get(id)?.el;
    if (!el) {
      el = document.createElementNS(SVG_NS, "polyline");
      el.setAttribute("fill", "none");
      el.setAttribute("stroke-linecap", "round");
      el.setAttribute("stroke-linejoin", "round");
      el.dataset.routeId = id;
    }
    this.routes.set(id, { path, style, el });
    this.layout();
  }

  removeRoute(id: string): void {
    this.routes.get(id)?.el.remove();
    this.routes.delete(id);
  }

  addMarker(id: string, position: LngLat, opts: MarkerOptions): void {
    this.removeMarker(id);
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;z-index:${opts.zIndex ?? 100}`;
    el.innerHTML = opts.html;
    if (opts.title) el.title = opts.title;
    if (opts.onClick) {
      el.style.cursor = "pointer";
      el.addEventListener("click", opts.onClick);
    }
    this.layer.appendChild(el);
    this.markers.set(id, { position, opts, el });
    this.layout();
  }

  removeMarker(id: string): void {
    this.markers.get(id)?.el.remove();
    this.markers.delete(id);
  }

  fitBounds(points: LngLat[], paddingPx = 40): void {
    const b = boundsOf(points);
    if (!b) return;
    this.view = { bounds: b, padding: paddingPx };
    this.layout();
  }

  /** 간이 지도는 이동을 지원하지 않는다 (경로 전체가 늘 보인다) */
  panTo(): void {}

  openPopup(position: LngLat, content: HTMLElement): void {
    this.closePopup();
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;z-index:1000";
    el.appendChild(content);
    this.layer.appendChild(el);
    this.popup = { position, el };
    this.layout();
  }

  closePopup(): void {
    this.popup?.el.remove();
    this.popup = null;
  }

  /** 맞춘 경계의 축척을 웹 지도 줌 값으로 (CCTV 처럼 줌에 따라 개수를 줄이는 표시용). 경계 전이면 14 */
  getZoom(): number {
    const proj = this.project();
    if (!proj || !this.view) return 14;
    const [[minLng, minLat], [, maxLat]] = this.view.bounds;
    const lat = (minLat + maxLat) / 2;
    // 위도 0.01° 가 화면에서 몇 px 인지 → 1px 당 m → 줌
    const px = Math.abs(proj([minLng, lat])[1] - proj([minLng, lat + 0.01])[1]);
    if (!(px > 0)) return 14;
    const mPerPx = (0.01 * 111_320) / px;
    return Math.log2((156_543.03392 * Math.cos((lat * Math.PI) / 180)) / mPerPx);
  }

  onZoomChange(): () => void {
    return () => {};
  }

  destroy(): void {
    this.resize?.disconnect();
    this.root.remove();
  }
}
