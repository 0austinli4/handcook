import type { GestureResult, TwoHandZoomResult } from './gestures';

export const CHANNEL_NAME = 'handcooking';

export interface GestureFrameMessage {
  type: 'gesture-frame';
  gesture: GestureResult;
  twoHandZoom: TwoHandZoomResult;
  handCount: number;
  camW: number;
  camH: number;
  frameNumber: number;
  /** Whether both hands are pinching (for two-hand zoom) */
  bothPinching: boolean;
}

export interface NoHandsMessage {
  type: 'no-hands';
  frameNumber: number;
}

export type ChannelMessage = GestureFrameMessage | NoHandsMessage;
