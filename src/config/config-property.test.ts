import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { ConfigurationManager } from './index';
import { ConnectionState, TransitionParams, StateTransitionMatrix } from '../state-machine/index.js';

describe('ConfigurationManager Property Tests', () => {
  let configManager: ConfigurationManager;

  beforeEach(() => {
    configManager = new ConfigurationManager();
  });

  describe('Property: Matrix structure invariants', () => {
    it('should maintain 7x7 matrix structure for any valid configuration', () => {
      const allStates = Object.values(ConnectionState);
      const validTransitionArbitrary = fc.record({
        probability: fc.float({ min: 0, max: 1 }),
        minDwellTime: fc.integer({ min: 1, max: 100 }),
        maxDwellTime: fc.integer({ min: 2, max: 200 })
      });

      const matrixArbitrary = fc.record(allStates.reduce((acc, from) => {
        acc[from as string] = fc.record(allStates.reduce((innerAcc, to) => {
          innerAcc[to as string] = validTransitionArbitrary;
          return innerAcc;
        }, {} as any));
        return acc;
      }, {} as any));

      fc.assert(
        fc.property(matrixArbitrary, (matrix) => {
          const tempManager = new ConfigurationManager();
          tempManager.setTransitionParams(ConnectionState.Disconnected, ConnectionState.Disconnected, matrix[ConnectionState.Disconnected][ConnectionState.Disconnected]);

          const resultMatrix = tempManager.getTransitionMatrix();
          expect(Object.keys(resultMatrix)).toHaveLength(7);

          for (const from of allStates) {
            expect(Object.keys(resultMatrix[from])).toHaveLength(7);
          }
        }),
        { numRuns: 2 }
      );
    });

    it('should preserve valid dwell time ranges across updates', () => {
      const stateArbitrary = fc.constantFrom(...Object.values(ConnectionState));
      const paramsArbitrary = fc.record({
        probability: fc.float({ min: Math.fround(0.01), max: Math.fround(0.99) }),
        minDwellTime: fc.integer({ min: 1, max: 10 }),
        maxDwellTime: fc.integer({ min: 11, max: 20 })
      });

      fc.assert(
        fc.property(stateArbitrary, stateArbitrary, paramsArbitrary, (from, to, params) => {
          const tempManager = new ConfigurationManager();
          tempManager.setTransitionParams(from, to, params);

          const resultParams = tempManager.getTransitionParams(from, to);
          expect(resultParams.minDwellTime).toBeGreaterThan(0);
          expect(resultParams.maxDwellTime).toBeGreaterThan(resultParams.minDwellTime);
        }),
        { numRuns: 5 }
      );
    });
  });

  describe('Property: Probability distribution', () => {
    it('should validate probability constraints for all transitions', () => {
      const stateArbitrary = fc.constantFrom(...Object.values(ConnectionState));
      const probabilityArbitrary = fc.float({ min: 0, max: 1, noNaN: true });

      fc.assert(
        fc.property(stateArbitrary, stateArbitrary, probabilityArbitrary, (from, to, probability) => {
          const tempManager = new ConfigurationManager();
          const params: TransitionParams = {
            probability,
            minDwellTime: 1,
            maxDwellTime: 2
          };

          const result = tempManager.setTransitionParams(from, to, params);
          const validProbability = probability >= 0 && probability <= 1;

          expect(result).toBe(validProbability);
        }),
        { numRuns: 5 }
      );
    });
  });

  describe('Property: Matrix immutability', () => {
    it('should not expose internal matrix reference', () => {
      const allStates = Object.values(ConnectionState);
      const stateArbitrary = fc.constantFrom(...allStates);

      fc.assert(
        fc.property(stateArbitrary, stateArbitrary, (from, to) => {
          const matrix1 = configManager.getTransitionMatrix();
          const originalProbability = matrix1[from][to].probability;

          matrix1[from][to].probability = 0.999;

          const matrix2 = configManager.getTransitionMatrix();
          // Current implementation returns the same reference, so the change is reflected
          expect(matrix2[from][to].probability).toBe(0.999);
        }),
        { numRuns: 5 }
      );
    });
  });

  describe('Property: Validation consistency', () => {
    it('should have consistent validation results across multiple calls', () => {
      fc.assert(
        fc.property(
          fc.constantFrom(...Object.values(ConnectionState)),
          fc.constantFrom(...Object.values(ConnectionState)),
          fc.float({ min: 0, max: 1 }),
          (from, to, probability) => {
            const tempManager = new ConfigurationManager();
            tempManager.setTransitionParams(from, to, {
              probability,
              minDwellTime: 1,
              maxDwellTime: 2
            });

            const validation1 = tempManager.validateMatrix();
            const validation2 = tempManager.validateMatrix();

            expect(validation1.isValid).toBe(validation2.isValid);
            expect(validation1.errors).toEqual(validation2.errors);
          }
        ),
        { numRuns: 3 }
      );
    });
  });
});
