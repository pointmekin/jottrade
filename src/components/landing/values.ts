import type { CSSProperties } from "react";
import { formatMoney } from "@/lib/currency";

export const signed = (value: number) =>
	formatMoney(value, undefined, { signed: true });

/** The part of a scene, from 0 to 1, in which one thing moves. The classes are in `src/landing.css`. */
export const during = (from: number, to: number, more?: CSSProperties) =>
	({ "--from": from, "--to": to, ...more }) as CSSProperties;
