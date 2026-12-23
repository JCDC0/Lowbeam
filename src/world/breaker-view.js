import { Group } from 'three';

export class BreakerView {
  constructor(list, grid) { this.list = list; this.grid = grid; this.group = new Group(); }
  update(dt, camera) {}
}
