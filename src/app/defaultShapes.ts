import type { PluginContext } from "../api";
import { Circle } from "../model/Circle";
import { Ellipse } from "../model/Ellipse";
import { Group } from "../model/Group";
import { Line } from "../model/Line";
import { Rect } from "../model/Rect";
import { Text } from "../model/Text";

export function registerDefaultShapes(context: PluginContext): void {
  context.registerShape("rect", Rect);
  context.registerShape("circle", Circle);
  context.registerShape("ellipse", Ellipse);
  context.registerShape("line", Line);
  context.registerShape("text", Text);
  context.registerShape("g", Group);
}
