require('dotenv').config();
const fs = require('fs-extra');
const path = require('path');
const mysql = require('mysql2/promise');
const puppeteer = require('puppeteer');
const archiver = require('archiver');

// 检查是否使用模拟模式
const USE_MOCK_DATA = process.env.USE_MOCK_DATA === 'true' || false;

// 创建输出目录
const outputDir = process.env.OUTPUT_DIR || './output';
const pdfDir = path.join(outputDir, 'pdfs');
const zipDir = path.join(outputDir, 'zips');

// 模拟数据
const mockData = [
  {
    title: '示例文档1',
    policy_level: '校级',
    policy_year: '2023',
    college_name: '示例大学',
    school_id: '1001',
    html_content: `
      <!DOCTYPE html>
      <html>
      <head>
        <title>示例文档1</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          h1 { color: #2c3e50; }
          p { line-height: 1.6; }
        </style>
      </head>
      <body>
        <h1>示例文档1</h1>
        <p>这是一个示例HTML文档，用于测试HTML到PDF的转换功能。</p>
        <p>当无法连接到数据库时，此示例数据将被用于演示目的。</p>
      </body>
      </html>
    `
  },
  {
    title: '示例文档2',
    policy_level: '院级',
    policy_year: '2022',
    college_name: '示例大学',
    school_id: '1001',
    html_content: `
      <!DOCTYPE html>
      <html>
      <head>
        <title>示例文档2</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; background-color: #f9f9f9; }
          h1 { color: #3498db; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
          th { background-color: #f2f2f2; }
        </style>
      </head>
      <body>
        <h1>示例文档2</h1>
        <p>这是另一个示例HTML文档，包含表格元素。</p>
        <table>
          <tr>
            <th>项目</th>
            <th>描述</th>
          </tr>
          <tr>
            <td>HTML转PDF</td>
            <td>使用Puppeteer将HTML内容转换为PDF文件</td>
          </tr>
          <tr>
            <td>批量处理</td>
            <td>批量处理多个HTML文档并生成PDF</td>
          </tr>
        </table>
      </body>
      </html>
    `
  },
  {
    title: '示例文档3',
    policy_level: '校级',
    policy_year: '2021',
    college_name: '另一所大学',
    school_id: '1002',
    html_content: `
      <!DOCTYPE html>
      <html>
      <head>
        <title>示例文档3</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          h1 { color: #e74c3c; }
          .box { border: 1px solid #ccc; padding: 15px; margin: 10px 0; border-radius: 5px; }
        </style>
      </head>
      <body>
        <h1>示例文档3</h1>
        <div class="box">
          <h2>HTML转PDF工具</h2>
          <p>这个工具可以将HTML内容转换为PDF文件，并按批次打包成ZIP文件。</p>
        </div>
        <div class="box">
          <h2>使用说明</h2>
          <p>正常情况下，此工具会从数据库中获取HTML内容。</p>
          <p>当前正在使用模拟数据进行测试。</p>
        </div>
      </body>
      </html>
    `
  }
];

// 模拟学校数据
const mockSchools = [
  { id: '1001', name: '示例大学' },
  { id: '1002', name: '另一所大学' }
];

async function setupDirectories() {
  await fs.ensureDir(outputDir);
  await fs.ensureDir(pdfDir);
  await fs.ensureDir(zipDir);
  
  // 清空目录
  await fs.emptyDir(pdfDir);
  await fs.emptyDir(zipDir);
  
  // 注意：不再在这里创建校级和院级子目录
  // 将在处理每个学校时动态创建学校文件夹及其下的校级和院级子目录
}

// 数据库连接
async function connectToDatabase() {
  try {
    console.log('尝试连接到数据库...');
    return await mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      port: process.env.DB_PORT || 3306,
      connectTimeout: 10000 // 10秒超时
    });
  } catch (error) {
    console.error('数据库连接失败:', error.message);
    if (USE_MOCK_DATA) {
      console.log('将使用模拟数据继续...');
      return null;
    } else {
      throw new Error('数据库连接失败，请检查配置或设置 USE_MOCK_DATA=true 使用模拟数据');
    }
  }
}

// 获取所有学校ID
async function fetchAllSchoolIds(connection) {
  if (!connection) {
    console.log('使用模拟学校ID...');
    return mockSchools.map(school => school.id);
  }
  
  try {
    console.log('从数据库获取所有学校ID...');
    const [rows] = await connection.execute(
      `SELECT DISTINCT id FROM material_policy_school`
    );
    
    const schoolIds = rows.map(row => row.id);
    console.log(`获取到 ${schoolIds.length} 个学校ID`);
    return schoolIds;
  } catch (error) {
    console.error('获取学校ID失败:', error.message);
    if (USE_MOCK_DATA) {
      console.log('将使用模拟学校ID继续...');
      return mockSchools.map(school => school.id);
    } else {
      throw error;
    }
  }
}

// 从数据库获取HTML内容
async function fetchHtmlContent(connection, schoolId = null) {
  if (!connection) {
    console.log('使用模拟数据...');
    if (schoolId) {
      return mockData.filter(item => item.school_id === schoolId);
    }
    return mockData;
  }
  
  try {
    // 构建查询条件
    let whereClause = '';
    let params = [];
    
    if (schoolId) {
      whereClause = 'WHERE school_id = ? and policy_type = 1';
      params = [schoolId];
    }
    
    // 修改查询，确保获取所有需要的字段
    const [rows] = await connection.execute(
      `SELECT 
        ${process.env.HTML_FIELD} as html_content, 
        ${process.env.TITLE_FIELD} as title, 
        school_id,
        policy_level,
        policy_year,
        college_name
      FROM ${process.env.DB_TABLE} 
      ${whereClause}`,
      params
    );
    return rows;
  } catch (error) {
    console.error('从数据库获取数据失败:', error.message);
    if (USE_MOCK_DATA) {
      console.log('将使用模拟数据继续...');
      if (schoolId) {
        return mockData.filter(item => item.school_id === schoolId);
      }
      return mockData;
    } else {
      throw error;
    }
  }
}

// 从数据库获取学校信息
async function fetchSchoolInfo(connection, schoolIds) {
  if (!connection) {
    console.log('使用模拟学校数据...');
    return mockSchools;
  }
  
  try {
    // 如果没有学校ID，返回空数组
    if (!schoolIds || schoolIds.length === 0) {
      return [];
    }
    
    // 构建IN查询的参数
    const placeholders = schoolIds.map(() => '?').join(',');
    
    // 查询学校信息
    const [rows] = await connection.execute(
      `SELECT id, name FROM material_policy_school WHERE id IN (${placeholders})`,
      schoolIds
    );
    
    console.log(`从数据库获取到 ${rows.length} 所学校的信息`);
    return rows;
  } catch (error) {
    console.error('从数据库获取学校信息失败:', error.message);
    if (USE_MOCK_DATA) {
      console.log('将使用模拟学校数据继续...');
      return mockSchools;
    } else {
      throw error;
    }
  }
}

// 添加水印到HTML内容
function addWatermark(htmlContent) {
  try {
    // 检查水印是否启用
    const watermarkEnabled = process.env.WATERMARK_ENABLED === 'true';
    if (!watermarkEnabled) {
      console.log('水印功能已禁用，跳过水印添加');
      return htmlContent;
    }
    
    // 检查HTML内容是否为空或无效
    if (!htmlContent || typeof htmlContent !== 'string' || htmlContent === 'null' || htmlContent === null) {
      console.warn('HTML内容为空或无效，将使用基本HTML结构');
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><title>空文档</title></head>
        <body><p>此文档内容为空</p></body>
        </html>
      `;
    }
    
    // 创建水印样式
    const watermarkStyle = `
      @media print {
        @font-face {
          font-family: 'WatermarkFont';
          src: local('SimHei'), local('Microsoft YaHei'), local('Arial');
        }
        
        .watermark-container {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          z-index: 9999;
          pointer-events: none;
          page-break-inside: avoid;
        }
        
        .watermark-grid {
          display: grid;
          grid-template-rows: repeat(3, 1fr);
          grid-template-columns: repeat(3, 1fr);
          width: 100%;
          height: 100%;
        }
        
        .watermark {
          display: flex;
          justify-content: center;
          align-items: center;
          color: rgba(100, 100, 100, 0.15);
          font-family: 'WatermarkFont', SimHei, 'Microsoft YaHei', Arial, sans-serif;
          font-size: 48px;
          font-weight: bold;
          transform: rotate(-30deg);
          text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.1);
          user-select: none;
        }
      }
    `;
    
    // 创建水印HTML
    let watermarkHtml = `
      <div class="watermark-container">
        <div class="watermark-grid">
    `;
    
    // 创建9个水印元素 (3行3列)
    for (let i = 0; i < 9; i++) {
      watermarkHtml += `<div class="watermark">${process.env.WATERMARK_TEXT}</div>`;
    }
    
    watermarkHtml += `
        </div>
      </div>
    `;
    
    // 检查HTML是否包含基本结构
    let modifiedHtml = htmlContent;
    
    // 确保HTML有html标签
    if (!modifiedHtml.includes('<html')) {
      modifiedHtml = `<!DOCTYPE html><html>${modifiedHtml}</html>`;
    }
    
    // 确保HTML有head标签
    if (!modifiedHtml.includes('<head')) {
      modifiedHtml = modifiedHtml.replace(/<html[^>]*>/i, '$&<head><title>文档</title></head>');
    }
    
    // 确保HTML有body标签
    if (!modifiedHtml.includes('<body')) {
      modifiedHtml = modifiedHtml.replace(/<\/head>/i, '$&<body></body>');
    }
    
    // 在HTML的head中添加水印样式
    const headMatch = modifiedHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
    
    if (headMatch && headMatch[1]) {
      const headContent = headMatch[1];
      const newHeadContent = headContent + `<style>${watermarkStyle}</style><style>td{border: 1px solid #000;}</style>`;
      modifiedHtml = modifiedHtml.replace(headContent, newHeadContent);
    } else {
      // 如果没有找到head内容，直接在head标签后添加样式
      modifiedHtml = modifiedHtml.replace(/<head[^>]*>/i, '$&<style>' + watermarkStyle + '</style><style>td{border: 1px solid #000;}</style>');
    }
    
    // 在HTML的body中添加水印元素
    const bodyMatch = modifiedHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    
    if (bodyMatch && bodyMatch[1]) {
      const bodyContent = bodyMatch[1];
      const newBodyContent = bodyContent + watermarkHtml;
      modifiedHtml = modifiedHtml.replace(bodyContent, newBodyContent);
    } else {
      // 如果没有找到body内容，直接在body标签后添加水印
      modifiedHtml = modifiedHtml.replace(/<body[^>]*>/i, '$&' + watermarkHtml);
    }
    
    return modifiedHtml;
  } catch (error) {
    console.error('添加水印时出错:', error.message);
    // 返回原始HTML，确保转换过程不会中断
    return htmlContent;
  }
}

// 将HTML转换为PDF
async function convertHtmlToPdf(htmlContent, outputPath) {
  try {
    console.log('启动浏览器...');
    
    // 检查水印是否启用
    const watermarkEnabled = process.env.WATERMARK_ENABLED === 'true';
    
    // 添加水印到HTML内容
    let htmlWithWatermark;
    if (watermarkEnabled) {
      try {
        htmlWithWatermark = addWatermark(htmlContent);
        console.log('水印已添加到HTML内容');
      } catch (error) {
        console.error('添加水印失败，将使用原始HTML:', error.message);
        htmlWithWatermark = htmlContent;
      }
    } else {
      htmlWithWatermark = htmlContent;
      console.log('水印功能已禁用，使用原始HTML内容');
    }
    
    // 增强的浏览器启动选项
    const browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1280,720'
      ],
      ignoreHTTPSErrors: true,
      // 尝试使用系统安装的Chrome
      executablePath: process.env.CHROME_PATH || undefined
    });
    
    console.log('浏览器启动成功，创建新页面...');
    const page = await browser.newPage();
    
    // 检查HTML内容是否为空或无效
    let finalHtmlContent = htmlWithWatermark;
    if (!finalHtmlContent || finalHtmlContent.trim() === '' || finalHtmlContent === 'null' || finalHtmlContent === null || finalHtmlContent === '<head><style> td, th {padding: 5px 10px;border: 1px solid #DDD;}</style>null</head>') {
      console.warn('HTML内容为空，将使用默认HTML结构');
      finalHtmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>空文档</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 40px; color: #333; }
            h1 { color: #666; text-align: center; margin-top: 100px; }
            td { border: 1px solid #000; }
          </style>
        </head>
        <body>
          <h1>此文档内容为空</h1>
          <p style="text-align: center;">该文档没有可显示的内容</p>
        </body>
        </html>
      `;
    }
    
    // 如果水印启用，添加页面评估函数确保每页都有水印
    if (watermarkEnabled) {
      await page.evaluateOnNewDocument(() => {
        // 在每个新页面上执行的JavaScript
        window.onbeforeprint = () => {
          // 确保水印在打印时可见
          const watermarks = document.querySelectorAll('.watermark-container');
          watermarks.forEach(watermark => {
            watermark.style.display = 'block';
          });
        };
      });
    } else {
      // 如果水印禁用，确保没有水印相关的JavaScript执行
      await page.evaluateOnNewDocument(() => {
        // 清除任何可能的水印相关设置
        window.onbeforeprint = null;
      });
    }
    
    console.log('设置页面内容...');
    await page.setContent(finalHtmlContent, {
      waitUntil: 'networkidle0',
      timeout: 60000 // 增加超时时间到60秒
    });
    
    // 在页面上执行脚本，确保水印正确显示（仅当水印启用时）
    if (watermarkEnabled) {
      await page.evaluate(() => {
        try {
          // 创建字体样式
          const style = document.createElement('style');
          style.textContent = `
            @font-face {
              font-family: 'WatermarkFont';
              src: local('SimHei'), local('Microsoft YaHei'), local('Arial');
            }
          `;
          document.head.appendChild(style);
        
        // 如果水印容器不存在，创建一个
        if (!document.querySelector('.watermark-container')) {
          const watermarkContainer = document.createElement('div');
          watermarkContainer.className = 'watermark-container';
          watermarkContainer.style.position = 'fixed';
          watermarkContainer.style.top = '0';
          watermarkContainer.style.left = '0';
          watermarkContainer.style.width = '100%';
          watermarkContainer.style.height = '100%';
          watermarkContainer.style.zIndex = '9999';
          watermarkContainer.style.pointerEvents = 'none';
          
          const watermarkGrid = document.createElement('div');
          watermarkGrid.className = 'watermark-grid';
          watermarkGrid.style.display = 'grid';
          watermarkGrid.style.gridTemplateRows = 'repeat(3, 1fr)';
          watermarkGrid.style.gridTemplateColumns = 'repeat(3, 1fr)';
          watermarkGrid.style.width = '100%';
          watermarkGrid.style.height = '100%';
          
          for (let i = 0; i < 9; i++) {
            const watermark = document.createElement('div');
            watermark.className = 'watermark';
            watermark.textContent = '水印';
            watermark.style.display = 'flex';
            watermark.style.justifyContent = 'center';
            watermark.style.alignItems = 'center';
            watermark.style.color = 'rgba(100, 100, 100, 0.15)';
            watermark.style.fontFamily = "'WatermarkFont', SimHei, 'Microsoft YaHei', Arial, sans-serif";
            watermark.style.fontSize = '48px';
            watermark.style.fontWeight = 'bold';
            watermark.style.transform = 'rotate(-30deg)';
            watermark.style.textShadow = '1px 1px 2px rgba(0, 0, 0, 0.1)';
            watermark.style.userSelect = 'none';
            
            watermarkGrid.appendChild(watermark);
          }
          
          watermarkContainer.appendChild(watermarkGrid);
          document.body.appendChild(watermarkContainer);
        }
        
        // 触发打印事件，确保水印在PDF中正确显示
        window.dispatchEvent(new Event('beforeprint'));
      } catch (error) {
        console.warn('页面脚本执行出错:', error);
      }
    });
    }
    
    console.log('生成PDF...');
    await page.pdf({
      path: outputPath,
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '20mm',
        bottom: '20mm',
        left: '20mm'
      },
      timeout: 60000 // 增加超时时间到60秒
    });
    
    console.log('关闭浏览器...');
    await browser.close();
    console.log('PDF生成成功:', outputPath);
    return true;
  } catch (error) {
    console.error('PDF转换失败:', error.message);
    return false;
  }
}

// 创建ZIP压缩包
async function createZipArchive(files, outputPath, schoolName) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath);
    const archive = archiver('zip', {
      zlib: { level: 9 } // 最高压缩级别
    });
    
    output.on('close', () => {
      console.log(`ZIP创建成功: ${outputPath} - ${archive.pointer()} 字节`);
      resolve();
    });
    
    archive.on('error', (err) => {
      reject(err);
    });
    
    archive.pipe(output);
    
    // 添加文件到压缩包，保持政策级别文件夹结构
    files.forEach(file => {
      archive.file(file.path, { name: path.join(file.category || '', file.name) });
    });
    
    archive.finalize();
  });
}

// 清理文件名，移除不合法字符
function sanitizeFilename(filename) {
  if (!filename) return 'untitled';
  return filename.replace(/[/\\?%*:|"<>]/g, '-').trim();
}

// 生成PDF文件名
function generatePdfFilename(record, schoolName = '') {
  // 获取所需字段，如果不存在则使用默认值
  const title = record.title || 'untitled';
  const policyLevel = record.policy_level || '';
  const collegeName = record.college_name || '';
  
  // 固定政策年份为2026
  const policyYear = '2026';
  
  // 根据政策级别确定名称前缀
  let namePrefix = '';
  if (policyLevel.includes('校级')) {
    namePrefix = schoolName || '学校名称';
  } else if (policyLevel.includes('院级')) {
    namePrefix = collegeName || '学院名称';
    // 如果collegeName为空，使用学校名称+学院
    if (!collegeName || collegeName === 'null' || collegeName === 'undefined') {
      namePrefix = (schoolName || '学校') + '学院';
    }
  } else {
    namePrefix = schoolName || '未知';
  }
  
  // 构建文件名：名称前缀-政策级别-政策年份-标题
  let filename = `${namePrefix}-${policyLevel}-${policyYear}-${title}`;
  
  // 清理文件名并返回
  return sanitizeFilename(filename);
}

// 获取政策级别目录
function getPolicyLevelDir(policyLevel) {
  // 标准化政策级别
  if (!policyLevel) return '其他';
  
  // 检查是否为校级或院级
  if (policyLevel.includes('校级')) return '校级';
  if (policyLevel.includes('院级')) return '院级';
  
  // 如果不是校级或院级，返回原始值
  return policyLevel;
}

// 主函数
async function main() {
  try {
    console.log('开始HTML到PDF转换过程...');
    await setupDirectories();
    
    let connection = null;
    try {
      connection = await connectToDatabase();
    } catch (error) {
      if (!USE_MOCK_DATA) {
        console.error('无法继续，请检查数据库配置或设置 USE_MOCK_DATA=true');
        return;
      }
    }
    
    // 获取所有学校ID
    const allSchoolIds = await fetchAllSchoolIds(connection);
    console.log(`共找到 ${allSchoolIds.length} 个学校ID`);
    
    // 获取所有学校信息
    const schoolInfoList = await fetchSchoolInfo(connection, allSchoolIds);
    
    // 创建学校ID到学校名称的映射
    const schoolMap = {};
    schoolInfoList.forEach(school => {
      schoolMap[school.id] = school.name;
    });
    
    let totalSuccessCount = 0;
    let totalFailCount = 0;
    
    // 读取每几个学校为一个压缩包的配置
    const schoolsPerZip = parseInt(process.env.SCHOOLS_PER_ZIP) || 1;
    console.log(`配置：每 ${schoolsPerZip} 个学校为一个压缩包`);
    
    // 收集所有学校的PDF文件
    const allSchoolPdfFiles = [];
    const validSchoolIds = [];
    
    // 处理每个学校
    for (const schoolId of allSchoolIds) {
      console.log(`正在处理学校ID: ${schoolId}`);
      
      // 获取该学校的所有记录
      const schoolRecords = await fetchHtmlContent(connection, schoolId);
      console.log(`学校ID ${schoolId} 获取了 ${schoolRecords.length} 条记录`);
      
      // 如果没有记录，跳过该学校
      if (schoolRecords.length === 0) {
        console.log(`学校ID ${schoolId} 没有记录，跳过`);
        continue;
      }
      
      const schoolName = schoolMap[schoolId] || `未知学校(ID:${schoolId})`;
      console.log(`处理学校: ${schoolName}（ID: ${schoolId}），共 ${schoolRecords.length} 条记录`);
      
      let schoolSuccessCount = 0;
      let schoolFailCount = 0;
      
      // 该学校的PDF文件列表，按政策级别分类
      const schoolPdfFiles = [];
      
      // 创建以学校名称命名的文件夹
      const schoolNameSafe = sanitizeFilename(schoolName);
      const schoolDir = path.join(pdfDir, schoolNameSafe);
      await fs.ensureDir(schoolDir);
      
      // 在学校文件夹下创建校级和院级子目录
      await fs.ensureDir(path.join(schoolDir, '校级'));
      await fs.ensureDir(path.join(schoolDir, '院级'));
      
      // 处理该学校的所有记录
      for (let i = 0; i < schoolRecords.length; i++) {
        const record = schoolRecords[i];
        const pdfFilename = generatePdfFilename(record, schoolName);
        
        // 获取政策级别目录
        const policyLevelDir = getPolicyLevelDir(record.policy_level);
        
        // 确保政策级别目录存在（在学校文件夹下）
        await fs.ensureDir(path.join(schoolDir, policyLevelDir));
        
        // 生成PDF文件路径（在学校文件夹下的政策级别目录中）
        const pdfPath = path.join(schoolDir, policyLevelDir, `${pdfFilename}.pdf`);
        
        console.log(`处理 ${i + 1}/${schoolRecords.length}: ${pdfFilename} (学校: ${schoolName}, 级别: ${policyLevelDir})`);
        
        try {
          const success = await convertHtmlToPdf(`<head><style> td, th {padding: 5px 10px;border: 1px solid #DDD;}</style>${record.html_content}</head>`, pdfPath);
          
          if (success) {
            schoolSuccessCount++;
            totalSuccessCount++;
            schoolPdfFiles.push({
              path: pdfPath,
              name: `${pdfFilename}.pdf`,
              category: policyLevelDir, // 添加类别信息，用于在ZIP中创建子目录
              schoolName: schoolName,
              schoolId: schoolId
            });
          } else {
            schoolFailCount++;
            totalFailCount++;
            // 记录失败的记录ID
            const failedRecordId = record.id || 'unknown';
            await fs.appendFile(path.join(outputDir, 'failed_records.txt'), 
              `${failedRecordId},${schoolId},${schoolName},${pdfFilename}
`);
          }
        } catch (error) {
          schoolFailCount++;
          totalFailCount++;
          console.error(`处理 ${pdfFilename} 时出错:`, error);
          // 记录失败的记录ID
          const failedRecordId = record.id || 'unknown';
          await fs.appendFile(path.join(outputDir, 'failed_records.txt'), 
            `${failedRecordId},${schoolId},${schoolName},${pdfFilename},${error.message}
`);
        }
      }
      
      // 如果学校有成功的PDF文件，添加到总列表中
      if (schoolPdfFiles.length > 0) {
        allSchoolPdfFiles.push({
          schoolId: schoolId,
          schoolName: schoolName,
          pdfFiles: schoolPdfFiles
        });
        validSchoolIds.push(schoolId);
      }
      
      console.log(`学校 ${schoolName} 处理完成，成功: ${schoolSuccessCount}, 失败: ${schoolFailCount}`);
    }
    
    // 按学校数量分组创建压缩包
    if (allSchoolPdfFiles.length > 0) {
      console.log(`开始创建压缩包，共 ${allSchoolPdfFiles.length} 个有效学校`);
      
      let zipIndex = 1;
      let currentBatchFiles = [];
      let currentBatchSchools = [];
      
      for (let i = 0; i < allSchoolPdfFiles.length; i++) {
        const schoolData = allSchoolPdfFiles[i];
        currentBatchFiles = currentBatchFiles.concat(schoolData.pdfFiles);
        currentBatchSchools.push(schoolData.schoolName);
        
        // 如果达到配置的学校数量，创建压缩包
        if (currentBatchSchools.length >= schoolsPerZip) {
          const zipPath = path.join(zipDir, `batch_${zipIndex}.zip`);
          await createZipArchive(currentBatchFiles, zipPath, `批次${zipIndex}`);
          
          console.log(`压缩包 ${zipIndex} 创建完成，包含 ${currentBatchSchools.length} 个学校: ${currentBatchSchools.join(', ')}`);
          console.log(`压缩包 ${zipIndex} 包含 ${currentBatchFiles.length} 个PDF文件`);
          
          zipIndex++;
          currentBatchFiles = [];
          currentBatchSchools = [];
        }
      }
      
      // 处理剩余的学校（如果还有的话）
      if (currentBatchFiles.length > 0) {
        const zipPath = path.join(zipDir, `batch_${zipIndex}.zip`);
        await createZipArchive(currentBatchFiles, zipPath, `批次${zipIndex}`);
        
        console.log(`压缩包 ${zipIndex} 创建完成，包含 ${currentBatchSchools.length} 个学校: ${currentBatchSchools.join(', ')}`);
        console.log(`压缩包 ${zipIndex} 包含 ${currentBatchFiles.length} 个PDF文件`);
      }
      
      console.log(`共创建了 ${zipIndex - 1} 个压缩包`);
    }
    
    // 关闭数据库连接
    if (connection) {
      await connection.end();
      console.log('数据库连接已关闭');
    }
    
    console.log('所有PDF处理完成');
    console.log(`成功: ${totalSuccessCount}, 失败: ${totalFailCount}`);
    console.log(`PDF文件保存在: ${pdfDir}`);
    console.log(`ZIP文件保存在: ${zipDir}`);
    
    if (totalFailCount > 0 && totalSuccessCount === 0) {
      console.log('所有PDF都转换失败了');
      console.log('请确保已安装Chrome浏览器，或者设置CHROME_PATH环境变量指向Chrome可执行文件');
      console.log('可以尝试运行: npx puppeteer browsers install chrome');
    }
    
  } catch (error) {
    console.error('处理过程中发生错误:', error);
  }
}

main();