"use client";
/** 주변 주유소 마커·팝업 (MapAdapter 만 사용). 1등은 검정 말풍선 + 노란 "최저가" 탭으로 크게. 불러오면 조회 지점과 주유소가 보이게 지도를 맞춘다. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { MapAdapter } from "@/components/map/MapAdapter";
import { NEARBY_SOURCE_LABEL, type NearbySource } from "@/components/station/NearbySheet";
import StationPopup from "@/components/station/StationPopup";
import { markerHtml } from "@/components/station/StationLayer";
import type { NearbyResponse } from "@/lib/station/nearbyService";
import { distLabel, type StationItem } from "@/lib/station/stationView";
import type { LngLat } from "@/lib/shared/types";
import { shortStationName } from "@/lib/station/stationName";

const CENTER_ID = "nearby:center";

export function nearbyItems(data: NearbyResponse): StationItem[] {
  return data.stations.map((s) => ({
    station: { id: s.id, name: s.name, brand: s.brand, lng: s.lng, lat: s.lat, prices: { [data.fuel]: s.price }, distFromRouteM: s.distM, distAlongRouteM: 0 },
    providers: [],
    along: {},
  }));
}

export interface NearbyLayerProps {
  adapter: MapAdapter | null;
  data: NearbyResponse;
  /** 레이어가 사라질 때(다른 보기·숨기기) 지도를 되돌릴 점들 (경로) */
  restorePoints?: LngLat[];
  source: NearbySource;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  renderActions?: (item: StationItem) => ReactNode;
}

export default function NearbyLayer({ adapter, data, restorePoints, source, selectedId, onSelect, renderActions }: NearbyLayerProps) {
  const [popupEl] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const drawn = useRef(new Set<string>());
  const items = useMemo(() => nearbyItems(data), [data]);
  const bestId = items[0]?.station.id;

  // 새로 불러온 결과면 지도를 그 주변으로
  useEffect(() => {
    if (!adapter) return;
    adapter.fitBounds([data.center, ...items.map((i): LngLat => [i.station.lng, i.station.lat])], 40);
  }, [adapter, data, items]);

  useEffect(() => {
    if (!adapter) return;
    const next = new Set<string>();
    adapter.addMarker(CENTER_ID, data.center, {
      html: `<div style="width:14px;height:14px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.2)"></div>`,
      anchor: [10, 10],
      zIndex: 400,
      title: NEARBY_SOURCE_LABEL[source],
    });
    next.add(CENTER_ID);
    for (const item of items) {
      const id = `nearby:${item.station.id}`;
      const best = item.station.id === bestId;
      const selected = item.station.id === selectedId;
      adapter.addMarker(id, [item.station.lng, item.station.lat], {
        html: markerHtml(item, data.fuel, best, selected),
        anchor: [0, 0],
        zIndex: selected ? 900 : best ? 700 : 500,
        title: shortStationName(item.station.name, item.station.brand),
        onClick: () => onSelect(item.station.id),
      });
      next.add(id);
    }
    for (const id of drawn.current) if (!next.has(id)) adapter.removeMarker(id);
    drawn.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, items, selectedId, source]);

  const restore = useRef(restorePoints);
  useEffect(() => {
    restore.current = restorePoints;
  }, [restorePoints]);
  useEffect(
    () => () => {
      if (!adapter) return;
      for (const id of drawn.current) adapter.removeMarker(id);
      drawn.current.clear();
      adapter.closePopup();
      // 주변에 맞춰 둔 지도를 경로로 되돌린다
      if (restore.current?.length) adapter.fitBounds(restore.current, 48);
    },
    [adapter],
  );

  const selected = items.find((i) => i.station.id === selectedId) ?? null;
  useEffect(() => {
    if (!adapter || !popupEl) return;
    if (selected) adapter.openPopup([selected.station.lng, selected.station.lat], popupEl);
    else adapter.closePopup();
  }, [adapter, popupEl, selected]);

  if (!popupEl || !selected) return null;
  return createPortal(
    <StationPopup
      item={selected}
      fuel={data.fuel}
      note={`${NEARBY_SOURCE_LABEL[source]}에서 ${distLabel(selected.station.distFromRouteM)}`}
      onClose={() => onSelect(null)}
      actions={renderActions?.(selected)}
    />,
    popupEl,
  );
}
