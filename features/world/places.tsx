"use client";
/** 세계형이 홈에 더하는 주소(/invite · /my-worlds · /b/<게시판>/<세계>/char · play · lists · places · blocks · tool) — 세계형이 없는 빌드에서는 없는 주소와 같은 화면이에요 */
import dynamic from "next/dynamic";
import { NotFoundGate } from "@/app/NotFoundGate";
import { WORLD_UI } from "@/lib/world/built";

const Invite = dynamic(() => import("./InviteScreen").then((m) => m.InviteScreen));
const Char = dynamic(() => import("./char/CharPlace").then((m) => m.CharPlace));
const Play = dynamic(() => import("./play/PlayPlace").then((m) => m.PlayPlace));
const Lists = dynamic(() => import("./lists/ListPlace").then((m) => m.ListPlace));
const Places = dynamic(() => import("./placeEdit/PlaceDesk").then((m) => m.PlaceDesk));
const Blocks = dynamic(() => import("./blockEdit/BlockDesk").then((m) => m.BlockDesk));
const Tool = dynamic(() => import("./tool/ToolDesk").then((m) => m.ToolDesk));
const Mine = dynamic(() => import("./MyWorlds").then((m) => m.MyWorlds));

export const InvitePlace = () => (WORLD_UI ? <Invite /> : <NotFoundGate />);
export const MyWorldsPlace = () => (WORLD_UI ? <Mine /> : <NotFoundGate />);
export const WorldCharPlace = (p: { boardId: string; worldId: string }) => (WORLD_UI ? <Char {...p} /> : <NotFoundGate />);
export const WorldPlayPlace = (p: { boardId: string; worldId: string }) => (WORLD_UI ? <Play {...p} /> : <NotFoundGate />);
export const WorldListsPlace = (p: { boardId: string; worldId: string }) => (WORLD_UI ? <Lists {...p} /> : <NotFoundGate />);
export const WorldPlacesPlace = (p: { boardId: string; worldId: string }) => (WORLD_UI ? <Places {...p} /> : <NotFoundGate />);
export const WorldBlocksPlace = (p: { boardId: string; worldId: string }) => (WORLD_UI ? <Blocks {...p} /> : <NotFoundGate />);
export const WorldToolPlace = (p: { boardId: string; worldId: string }) => (WORLD_UI ? <Tool {...p} /> : <NotFoundGate />);
