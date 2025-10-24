const fs = require('fs');
const path = require('path');
const archiver = require('archiver');

async function createZipArchive(files, zipPath, description) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    
    output.on('close', () => {
      console.log(`${description} 创建完成: ${zipPath} (${archive.pointer()} bytes)`);
      resolve();
    });
    
    archive.on('error', reject);
    archive.pipe(output);
    
    // 添加文件到压缩包，保持完整的目录层级结构
    files.forEach(file => {
      // 直接使用file.name作为压缩包内的路径，因为file.name已经包含了完整的目录结构
      archive.file(file.path, { name: file.name });
    });
    
    archive.finalize();
  });
}

async function collectRealPdfFiles() {
  console.log('收集实际生成的PDF文件...');
  
  const pdfDir = 'output/pdfs';
  const allSchoolPdfFiles = [];
  
  try {
    // 读取所有学校文件夹
    const schoolDirs = await fs.promises.readdir(pdfDir);
    
    for (const schoolDir of schoolDirs) {
      const schoolPath = path.join(pdfDir, schoolDir);
      const stat = await fs.promises.stat(schoolPath);
      
      if (stat.isDirectory()) {
        const schoolPdfFiles = [];
        
        // 读取校级和院级文件夹
        const levelDirs = await fs.promises.readdir(schoolPath);
        
        for (const levelDir of levelDirs) {
          const levelPath = path.join(schoolPath, levelDir);
          const levelStat = await fs.promises.stat(levelPath);
          
          if (levelStat.isDirectory()) {
            // 读取该级别的所有PDF文件
            const pdfFiles = await fs.promises.readdir(levelPath);
            
            for (const pdfFile of pdfFiles) {
              if (pdfFile.endsWith('.pdf')) {
                const pdfPath = path.join(levelPath, pdfFile);
                schoolPdfFiles.push({
                  path: pdfPath,
                  name: path.join(schoolDir, levelDir, pdfFile),  // 保持完整路径结构
                  category: path.join(schoolDir, levelDir)  // 完整的目录层级
                });
              }
            }
          }
        }
        
        if (schoolPdfFiles.length > 0) {
          allSchoolPdfFiles.push({
            schoolName: schoolDir,
            pdfFiles: schoolPdfFiles
          });
        }
      }
    }
    
    return allSchoolPdfFiles;
  } catch (error) {
    console.error('收集PDF文件时出错:', error);
    return [];
  }
}

async function testRealZipCreation() {
  console.log('测试实际PDF文件的压缩包创建功能...');
  
  const allSchoolPdfFiles = await collectRealPdfFiles();
  
  if (allSchoolPdfFiles.length === 0) {
    console.log('没有找到PDF文件，请先运行主脚本生成PDF文件');
    return;
  }
  
  console.log(`找到 ${allSchoolPdfFiles.length} 个学校的PDF文件:`);
  allSchoolPdfFiles.forEach(school => {
    console.log(`  - ${school.schoolName}: ${school.pdfFiles.length} 个PDF文件`);
  });
  
  const zipDir = 'output/zips';
  const schoolsPerZip = 100; // 每个压缩包包含1个学校
  
  console.log(`配置：每 ${schoolsPerZip} 个学校为一个压缩包`);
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
      const zipPath = path.join(zipDir, `batch_${zipIndex}.rar`);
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
    const zipPath = path.join(zipDir, `batch_${zipIndex}.rar`);
    await createZipArchive(currentBatchFiles, zipPath, `批次${zipIndex}`);
    
    console.log(`压缩包 ${zipIndex} 创建完成，包含 ${currentBatchSchools.length} 个学校: ${currentBatchSchools.join(', ')}`);
    console.log(`压缩包 ${zipIndex} 包含 ${currentBatchFiles.length} 个PDF文件`);
  }
  
  console.log(`共创建了 ${zipIndex - 1} 个压缩包`);
  console.log('实际PDF文件压缩包创建功能测试完成！');
}

testRealZipCreation().catch(console.error);