import { describe, it, expect } from "vitest";
import {
  vec,
  addVec,
  subVec,
  scaleVec,
  dotVec,
  crossVec,
  lengthVec,
  normalizeVec,
  perpVec,
  lerpVec,
  dist,
  eqVec,
  signedAngle,
  dirsCollinear,
  segment,
  segmentLength,
  segmentDir,
  segmentPointAt,
  segmentProjectT,
  segmentLineDistance,
  segmentClosestPoint,
  segmentDistanceToPoint,
  segmentIsPointOn,
  segmentIsPointExtremity,
  segmentIntersection,
  segmentConfusedLength,
  polygonSignedArea,
  polygonArea,
  polygonCentroid,
  pointInPolygon,
} from "./geometry.ts";

describe("vector ops", () => {
  it("adds, subtracts, scales", () => {
    expect(addVec(vec(1, 2), vec(3, 4))).toEqual(vec(4, 6));
    expect(subVec(vec(1, 2), vec(3, 4))).toEqual(vec(-2, -2));
    expect(scaleVec(vec(1, 2), 3)).toEqual(vec(3, 6));
  });

  it("computes dot, cross, length", () => {
    expect(dotVec(vec(1, 0), vec(0, 1))).toBe(0);
    expect(crossVec(vec(1, 0), vec(0, 1))).toBe(1);
    expect(lengthVec(vec(3, 4))).toBe(5);
    expect(dist(vec(0, 0), vec(3, 4))).toBe(5);
  });

  it("normalizes and takes the right perpendicular", () => {
    expect(normalizeVec(vec(3, 4))).toEqual(vec(0.6, 0.8));
    expect(normalizeVec(vec(0, 0))).toEqual(vec(0, 0));
    expect(perpVec(vec(1, 0))).toEqual(vec(0, -1));
  });

  it("lerps and compares with epsilon", () => {
    expect(lerpVec(vec(0, 0), vec(10, 10), 0.25)).toEqual(vec(2.5, 2.5));
    expect(eqVec(vec(1, 1), vec(1.05, 0.96), 0.1)).toBe(true);
    expect(eqVec(vec(1, 1), vec(1.2, 1), 0.1)).toBe(false);
  });

  it("computes signed angles", () => {
    expect(signedAngle(vec(1, 0), vec(0, 1))).toBeCloseTo(Math.PI / 2);
    expect(signedAngle(vec(1, 0), vec(0, -1))).toBeCloseTo(-Math.PI / 2);
    expect(signedAngle(vec(1, 0), vec(-1, 0))).toBeCloseTo(Math.PI);
  });

  it("detects collinear directions", () => {
    expect(dirsCollinear(vec(1, 0), vec(2, 0))).toBe(true);
    expect(dirsCollinear(vec(1, 0), vec(-3, 0))).toBe(true);
    expect(dirsCollinear(vec(1, 0), vec(1, 0.0001))).toBe(true);
    expect(dirsCollinear(vec(1, 0), vec(0, 1))).toBe(false);
    expect(dirsCollinear(vec(0, 0), vec(1, 0))).toBe(false);
  });
});

describe("segment", () => {
  const s = segment(vec(0, 0), vec(10, 0));

  it("computes length, direction, points", () => {
    expect(segmentLength(s)).toBe(10);
    expect(segmentDir(s)).toEqual(vec(1, 0));
    expect(segmentPointAt(s, 0.5)).toEqual(vec(5, 0));
  });

  it("projects points as curvilinear abscissa", () => {
    expect(segmentProjectT(s, vec(4, 3))).toBeCloseTo(4);
    expect(segmentProjectT(s, vec(-2, 0))).toBeCloseTo(-2);
  });

  it("computes line distance and clamped closest point", () => {
    expect(segmentLineDistance(s, vec(4, 3))).toBeCloseTo(3);
    expect(segmentClosestPoint(s, vec(4, 3))).toEqual(vec(4, 0));
    expect(segmentClosestPoint(s, vec(-4, 3))).toEqual(vec(0, 0));
    expect(segmentClosestPoint(s, vec(14, 3))).toEqual(vec(10, 0));
    expect(segmentDistanceToPoint(s, vec(4, 3))).toBeCloseTo(3);
    expect(segmentDistanceToPoint(s, vec(-4, 0))).toBeCloseTo(4);
  });

  it("tests point membership", () => {
    expect(segmentIsPointOn(s, vec(5, 0.05), 0.1)).toBe(true);
    expect(segmentIsPointOn(s, vec(5, 1), 0.1)).toBe(false);
    expect(segmentIsPointOn(s, vec(11, 0), 0.1)).toBe(false);
    expect(segmentIsPointExtremity(s, vec(0.05, 0), 0.1)).toBe(true);
    expect(segmentIsPointExtremity(s, vec(5, 0), 0.1)).toBe(false);
  });

  it("intersects crossing segments", () => {
    const crossing = segment(vec(5, -5), vec(5, 5));
    expect(segmentIntersection(s, crossing)).toEqual(vec(5, 0));
  });

  it("intersects at endpoints", () => {
    const touching = segment(vec(10, 0), vec(10, 10));
    expect(segmentIntersection(s, touching)).toEqual(vec(10, 0));
  });

  it("returns null for disjoint, parallel and collinear segments", () => {
    expect(segmentIntersection(s, segment(vec(0, 5), vec(10, 5)))).toBeNull();
    expect(segmentIntersection(s, segment(vec(20, 0), vec(30, 0)))).toBeNull();
    expect(segmentIntersection(s, segment(vec(2, 0), vec(8, 0)))).toBeNull();
    expect(segmentIntersection(s, segment(vec(20, 20), vec(30, 30)))).toBeNull();
  });

  it("computes confused (overlap) length", () => {
    expect(segmentConfusedLength(s, segment(vec(5, 0), vec(15, 0)))).toBeCloseTo(5);
    expect(segmentConfusedLength(s, segment(vec(10, 0), vec(20, 0)))).toBeCloseTo(0);
    expect(segmentConfusedLength(s, segment(vec(2, 0), vec(8, 0)))).toBeCloseTo(6);
    expect(segmentConfusedLength(s, segment(vec(0, 5), vec(10, 5)))).toBe(0);
    // Reversed direction still overlaps.
    expect(segmentConfusedLength(s, segment(vec(15, 0), vec(5, 0)))).toBeCloseTo(5);
  });
});

describe("polygon", () => {
  const square = [vec(0, 0), vec(10, 0), vec(10, 10), vec(0, 10)];

  it("computes signed area and area", () => {
    expect(polygonSignedArea(square)).toBeCloseTo(100);
    expect(polygonSignedArea([...square].reverse())).toBeCloseTo(-100);
    expect(polygonArea(square)).toBeCloseTo(100);
  });

  it("computes the centroid", () => {
    const c = polygonCentroid(square);
    expect(c.x).toBeCloseTo(5);
    expect(c.y).toBeCloseTo(5);
  });

  it("tests point inclusion", () => {
    expect(pointInPolygon(vec(5, 5), square)).toBe(true);
    expect(pointInPolygon(vec(15, 5), square)).toBe(false);
    expect(pointInPolygon(vec(0, 5), square)).toBe(true); // boundary
    expect(pointInPolygon(vec(10, 10), square)).toBe(true); // corner
  });
});
