const FailureModule = (function() {
    const gravity = 9.81;
    const snowHeight = 40;
    const MIN_SLOPE_ANGLE = 5 * Math.PI / 180;

    function calculateShearStability(slopeAngle, snowDensity, tempGradient) {
        const angleRad = slopeAngle * Math.PI / 180;
        const snowDepth = snowHeight / 10;

        if (angleRad < MIN_SLOPE_ANGLE) {
            return {
                stabilityFactor: Infinity,
                shearStress: 0,
                shearStrength: Infinity,
                frictionAngle: 35,
                cohesion: 8,
                isStable: true
            };
        }

        const normalStress = snowDensity * gravity * snowDepth * Math.cos(angleRad) * Math.cos(angleRad) / 1000;
        const shearStress = snowDensity * gravity * snowDepth * Math.sin(angleRad) * Math.cos(angleRad) / 1000;

        const baseFrictionAngle = 35 - (tempGradient * 0.8);
        const frictionAngle = Math.max(baseFrictionAngle, 15);
        const cohesion = Math.max(8 - tempGradient * 0.35, 0.5);

        const shearStrength = normalStress * Math.tan(frictionAngle * Math.PI / 180) + cohesion / 100;
        const stabilityFactor = shearStrength / shearStress;

        return {
            stabilityFactor,
            shearStress,
            shearStrength,
            frictionAngle,
            cohesion,
            isStable: stabilityFactor >= 1
        };
    }

    function calculateCriticalAngle(snowDensity, tempGradient) {
        let low = 0, high = 60, criticalAngle = 0;
        for (let i = 0; i < 50; i++) {
            const mid = (low + high) / 2;
            const result = calculateShearStability(mid, snowDensity, tempGradient);
            if (result.isStable) {
                low = mid;
            } else {
                criticalAngle = mid;
                high = mid;
            }
        }
        return criticalAngle;
    }

    function calculateFailureSurface(slopeAngle, snowDensity, tempGradient, slopeLength) {
        const stability = calculateShearStability(slopeAngle, snowDensity, tempGradient);
        
        if (stability.isStable) {
            return {
                hasFailure: false,
                message: '雪层稳定，未发生破坏'
            };
        }

        const angleRad = slopeAngle * Math.PI / 180;
        const instabilityFactor = 1 - stability.stabilityFactor;
        const failureStartRatio = 0.5 + Math.random() * 0.2;
        const failureLengthRatio = Math.min(0.3 + instabilityFactor * 0.3, 0.5);
        
        const failureStartDist = slopeLength * failureStartRatio;
        const failureEndDist = Math.min(failureStartDist + slopeLength * failureLengthRatio, slopeLength);
        
        const snowDepth = snowHeight / 10;
        const unitWidthMass = snowDensity * snowDepth * (failureEndDist - failureStartDist);
        const totalReleasedMass = unitWidthMass * 10;
        
        const segmentCount = 5;
        const failureSegments = [];
        const segmentLength = (failureEndDist - failureStartDist) / segmentCount;
        
        for (let i = 0; i < segmentCount; i++) {
            const segStart = failureStartDist + i * segmentLength;
            const segEnd = segStart + segmentLength;
            const segStability = calculateShearStability(slopeAngle, snowDensity, tempGradient);
            
            failureSegments.push({
                id: i,
                startDist: segStart,
                endDist: segEnd,
                centerDist: (segStart + segEnd) / 2,
                localStability: segStability.stabilityFactor,
                failureProbability: Math.min(1, instabilityFactor * 1.5),
                estimatedParticles: Math.floor(200 / segmentCount * (0.8 + Math.random() * 0.4))
            });
        }

        return {
            hasFailure: true,
            slopeAngle,
            snowDensity,
            tempGradient,
            stabilityFactor: stability.stabilityFactor,
            instabilityFactor,
            failureSurface: {
                startDistance: failureStartDist,
                endDistance: failureEndDist,
                totalLength: failureEndDist - failureStartDist,
                segments: failureSegments
            },
            releasedSnow: {
                totalMass: totalReleasedMass,
                volume: totalReleasedMass / snowDensity,
                avgDepth: snowDepth,
                estimatedParticles: 200
            },
            initialConditions: {
                triggerPosition: (failureStartDist + failureEndDist) / 2 / slopeLength,
                maxExpectedVelocity: Math.sqrt(2 * gravity * (failureEndDist - failureStartDist) * Math.sin(angleRad)),
                estimatedRunoutDistance: slopeLength * (1.5 + instabilityFactor),
                branchCount: 3
            },
            metadata: {
                calculationTime: new Date().toISOString(),
                criterion: 'Mohr-Coulomb剪切破坏准则',
                version: '2.0'
            }
        };
    }

    function generateParticleInitialConditions(failureSurfaceData, startX, startY) {
        if (!failureSurfaceData.hasFailure) {
            return { particles: [], branches: [] };
        }

        const { failureSurface, initialConditions } = failureSurfaceData;
        const angleRad = failureSurfaceData.slopeAngle * Math.PI / 180;
        const particles = [];
        const branches = [];

        for (let b = 0; b < initialConditions.branchCount; b++) {
            branches.push({
                id: b,
                color: `hsl(${180 + b * 30}, 80%, 60%)`,
                particleIds: [],
                pathData: [],
                maxVelocity: 0
            });
        }

        let particleId = 0;
        failureSurface.segments.forEach(segment => {
            const particlesInSegment = segment.estimatedParticles;
            
            for (let i = 0; i < particlesInSegment; i++) {
                const branchId = particleId % initialConditions.branchCount;
                const offsetAlongSlope = segment.startDist + Math.random() * (segment.endDist - segment.startDist);
                const lateralOffset = (branchId - (initialConditions.branchCount - 1) / 2) * 8 + (Math.random() - 0.5) * 10;
                const depthOffset = Math.random() * 2;
                
                const x = startX + offsetAlongSlope * Math.cos(angleRad) + lateralOffset * Math.sin(angleRad);
                const y = startY - offsetAlongSlope * Math.sin(angleRad) + lateralOffset * Math.cos(angleRad) - depthOffset;
                
                const particle = {
                    id: particleId,
                    branchId: branchId,
                    segmentId: segment.id,
                    initialPosition: { x, y, dist: offsetAlongSlope },
                    x: x,
                    y: y,
                    vx: 0,
                    vy: 0,
                    mass: failureSurfaceData.snowDensity * (0.8 + Math.random() * 0.4),
                    size: Math.random() * 6 + 3,
                    active: true,
                    stopped: false
                };
                
                particles.push(particle);
                branches[branchId].particleIds.push(particleId);
                particleId++;
            }
        });

        return {
            particles,
            branches,
            totalParticles: particles.length,
            branchCount: branches.length,
            triggerPosition: initialConditions.triggerPosition
        };
    }

    return {
        calculateShearStability,
        calculateCriticalAngle,
        calculateFailureSurface,
        generateParticleInitialConditions,
        MIN_SLOPE_ANGLE
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = FailureModule;
}
