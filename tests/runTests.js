const { runner } = require('./integrationTests');
const fs = require('fs');
const path = require('path');

async function generateHTMLReport(results) {
    const reportPath = path.join(__dirname, 'test_report.html');
    
    const html = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>雪崩模拟测试报告</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: 'Microsoft YaHei', sans-serif;
            background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
            min-height: 100vh;
            color: #fff;
            padding: 40px;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
        }
        h1 {
            text-align: center;
            margin-bottom: 30px;
            font-size: 2.5em;
            text-shadow: 0 0 20px rgba(135, 206, 235, 0.5);
        }
        .summary {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 15px;
            padding: 30px;
            margin-bottom: 30px;
            backdrop-filter: blur(10px);
        }
        .summary h2 {
            margin-bottom: 20px;
            color: #87CEEB;
        }
        .stats {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 20px;
        }
        .stat-card {
            background: rgba(0, 0, 0, 0.2);
            border-radius: 10px;
            padding: 20px;
            text-align: center;
        }
        .stat-card.passed {
            border: 2px solid #4CAF50;
        }
        .stat-card.failed {
            border: 2px solid #f44336;
        }
        .stat-card.total {
            border: 2px solid #87CEEB;
        }
        .stat-card.rate {
            border: 2px solid #FFD700;
        }
        .stat-value {
            font-size: 2.5em;
            font-weight: bold;
            margin-bottom: 10px;
        }
        .stat-label {
            color: #aaa;
            font-size: 0.9em;
        }
        .test-suites {
            display: grid;
            gap: 20px;
        }
        .test-suite {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 15px;
            padding: 25px;
            backdrop-filter: blur(10px);
        }
        .test-suite h3 {
            color: #87CEEB;
            margin-bottom: 20px;
            font-size: 1.3em;
        }
        .test-case {
            background: rgba(0, 0, 0, 0.2);
            border-radius: 8px;
            padding: 15px;
            margin-bottom: 10px;
            display: flex;
            align-items: center;
            gap: 15px;
        }
        .test-case.passed {
            border-left: 4px solid #4CAF50;
        }
        .test-case.failed {
            border-left: 4px solid #f44336;
        }
        .status-icon {
            font-size: 1.5em;
            width: 30px;
            text-align: center;
        }
        .test-name {
            flex: 1;
        }
        .error-message {
            color: #ff6b6b;
            font-size: 0.9em;
            margin-top: 5px;
            font-style: italic;
        }
        .timestamp {
            text-align: center;
            color: #888;
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>❄️ 雪崩触发与运动模拟 - 测试报告</h1>
        
        <div class="summary">
            <h2>📊 测试摘要</h2>
            <div class="stats">
                <div class="stat-card total">
                    <div class="stat-value">${results.total}</div>
                    <div class="stat-label">总测试数</div>
                </div>
                <div class="stat-card passed">
                    <div class="stat-value" style="color: #4CAF50">${results.passed}</div>
                    <div class="stat-label">✅ 通过</div>
                </div>
                <div class="stat-card failed">
                    <div class="stat-value" style="color: #f44336">${results.failed}</div>
                    <div class="stat-label">❌ 失败</div>
                </div>
                <div class="stat-card rate">
                    <div class="stat-value" style="color: #FFD700">${((results.passed / results.total) * 100).toFixed(1)}%</div>
                    <div class="stat-label">⭐ 通过率</div>
                </div>
            </div>
        </div>
        
        <div class="test-suites">
            ${generateTestCasesHTML(results.testCases)}
        </div>
        
        <div class="timestamp">
            生成时间: ${new Date().toLocaleString('zh-CN')}
        </div>
    </div>
</body>
</html>`;
    
    fs.writeFileSync(reportPath, html, 'utf8');
    console.log(`\n📄 HTML测试报告已生成: ${reportPath}`);
}

function generateTestCasesHTML(testCases) {
    const suites = {};
    testCases.forEach(tc => {
        if (!suites[tc.suite]) {
            suites[tc.suite] = [];
        }
        suites[tc.suite].push(tc);
    });
    
    let html = '';
    for (const suiteName in suites) {
        const cases = suites[suiteName];
        const passed = cases.filter(c => c.passed).length;
        html += `
        <div class="test-suite">
            <h3>${suiteName} (${passed}/${cases.length} 通过)</h3>
            ${cases.map(tc => `
            <div class="test-case ${tc.passed ? 'passed' : 'failed'}">
                <div class="status-icon">${tc.passed ? '✅' : '❌'}</div>
                <div class="test-name">
                    ${tc.name}
                    ${tc.error ? `<div class="error-message">错误: ${tc.error}</div>` : ''}
                </div>
            </div>
            `).join('')}
        </div>`;
    }
    return html;
}

async function main() {
    console.log('\n🧪 开始运行雪崩模拟测试套件...\n');
    
    const results = await runner.run();
    
    await generateHTMLReport(results);
    
    const testDbPath = path.join(__dirname, 'test_avalanche.db');
    if (fs.existsSync(testDbPath)) {
        fs.unlinkSync(testDbPath);
    }
    
    console.log('\n✅ 测试完成!');
    
    process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(console.error);
