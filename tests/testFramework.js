const fs = require('fs');
const path = require('path');

class TestRunner {
    constructor() {
        this.tests = [];
        this.results = {
            passed: 0,
            failed: 0,
            total: 0,
            testCases: []
        };
    }

    describe(suiteName, fn) {
        this.currentSuite = suiteName;
        fn();
    }

    it(testName, fn) {
        this.tests.push({
            suite: this.currentSuite,
            name: testName,
            fn: fn
        });
    }

    async run() {
        console.log('='.repeat(70));
        console.log('🚀 开始执行雪崩模拟测试套件');
        console.log('='.repeat(70) + '\n');

        for (const test of this.tests) {
            this.results.total++;
            try {
                await test.fn();
                this.results.passed++;
                this.logResult(test.suite, test.name, true);
                this.results.testCases.push({
                    suite: test.suite,
                    name: test.name,
                    passed: true
                });
            } catch (error) {
                this.results.failed++;
                this.logResult(test.suite, test.name, false, error.message);
                this.results.testCases.push({
                    suite: test.suite,
                    name: test.name,
                    passed: false,
                    error: error.message
                });
            }
        }

        this.printSummary();
        return this.results;
    }

    logResult(suite, name, passed, error = '') {
        const status = passed ? '✅ PASS' : '❌ FAIL';
        console.log(`[${suite}] ${name}`);
        console.log(`  ${status}`);
        if (error) {
            console.log(`     错误: ${error}`);
        }
        console.log('');
    }

    printSummary() {
        console.log('='.repeat(70));
        console.log('📊 测试摘要');
        console.log('='.repeat(70));
        console.log(`总测试数: ${this.results.total}`);
        console.log(`✅ 通过: ${this.results.passed}`);
        console.log(`❌ 失败: ${this.results.failed}`);
        console.log(`成功率: ${((this.results.passed / this.results.total) * 100).toFixed(1)}%`);
        console.log('='.repeat(70));
    }

    assertEqual(actual, expected, message = '') {
        if (actual !== expected) {
            throw new Error(`${message} 期望: ${expected}, 实际: ${actual}`);
        }
    }

    assertNotEqual(actual, expected, message = '') {
        if (actual === expected) {
            throw new Error(`${message} 期望不等于: ${expected}, 实际: ${actual}`);
        }
    }

    assertTrue(value, message = '') {
        if (!value) {
            throw new Error(`${message} 期望为 true, 实际为 ${value}`);
        }
    }

    assertFalse(value, message = '') {
        if (value) {
            throw new Error(`${message} 期望为 false, 实际为 ${value}`);
        }
    }

    assertGreaterThan(a, b, message = '') {
        if (a <= b) {
            throw new Error(`${message} 期望 ${a} > ${b}`);
        }
    }

    assertLessThan(a, b, message = '') {
        if (a >= b) {
            throw new Error(`${message} 期望 ${a} < ${b}`);
        }
    }

    assertIsArray(value, message = '') {
        if (!Array.isArray(value)) {
            throw new Error(`${message} 期望为数组, 实际为 ${typeof value}`);
        }
    }

    assertArrayNotEmpty(value, message = '') {
        if (!Array.isArray(value) || value.length === 0) {
            throw new Error(`${message} 期望为非空数组`);
        }
    }

    assertHasProperty(obj, prop, message = '') {
        if (!(prop in obj)) {
            throw new Error(`${message} 期望对象包含属性 ${prop}`);
        }
    }
}

module.exports = TestRunner;
