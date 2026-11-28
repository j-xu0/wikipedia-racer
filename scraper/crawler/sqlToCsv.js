const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const db = new Database(path.join(__dirname, 'entries.db'));

// Optimize database for better performance
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = 1000000');
db.pragma('temp_store = MEMORY');

// Batch processing configuration
const BATCH_SIZE = 50000; // Increased for better performance
// Removed RECORD_LIMIT - process all records

// Set this flag to true to filter relationships to only those where both nodes exist in the nodes CSV
const FILTER_RELATIONSHIPS_TO_EXISTING_NODES = true;

const t1 = performance.now();

async function exportToCSV() {
  // Helper function to parse outlinks
  function parseOutlinks(outlinks) {
    if (!outlinks) return [];
    if (typeof outlinks === 'string') {
      try {
        return JSON.parse(outlinks);
      } catch (error) {
        console.error(`Error parsing outlinks:`, error);
        return [];
      }
    }
    return Array.isArray(outlinks) ? outlinks : [];
  }

  // Helper function to escape CSV fields
  function escapeCsvField(field) {
    if (field == null) return '';
    // Escape double quotes by doubling them, and wrap in quotes if contains comma, quote, or newline
    const needsQuotes = /[",\n]/.test(field);
    let escaped = field.replace(/"/g, '""');
    if (needsQuotes) {
      escaped = `"${escaped}"`;
    }
    return escaped;
  }

  // Get total count and calculate batches
  console.log(`Processing entries in batches of ${BATCH_SIZE}`);

  // Write nodes to CSV file in batches for memory efficiency
  const headers = "url:ID,title";
  const filePath = path.join(__dirname, "nodes.csv");

  // Initialize the file with headers using synchronous write for better performance
  fs.writeFileSync(filePath, `${headers}\n`, 'utf8');

  // Use memory-safe batching with periodic writes
  const validNodeUrls = new Set();
  let nodesBuffer = '';
  const NODES_MEMORY_SAFE_BATCH_SIZE = 20; // Increased for better performance

  // Prepare the statement for better performance
  const nodeStmt = db.prepare("SELECT url, title FROM entries WHERE url IS NOT NULL AND title IS NOT NULL AND (OUTLINKS IS NOT NULL AND OUTLINKS != '[]') ORDER BY url LIMIT ? OFFSET ?");

  console.log('Processing nodes...');
  let batchIndex = 0;
  let processedNodes = 0;
  
  while (true) {
    const offset = batchIndex * BATCH_SIZE;
    const batch = nodeStmt.all(BATCH_SIZE, offset);
    
    // If no more rows, break the loop
    if (batch.length === 0) break;
    
    // Build batch content as string for better performance
    let batchContent = '';
    for (const entry of batch) {
      batchContent += `${escapeCsvField(entry.url)},${escapeCsvField(entry.title)}\n`;
      validNodeUrls.add(entry.url);
    }
    
    nodesBuffer += batchContent;
    processedNodes += batch.length;
    
    // Write to file periodically to avoid memory issues
    if (batchIndex % NODES_MEMORY_SAFE_BATCH_SIZE === 0 || batch.length < BATCH_SIZE) {
      if (nodesBuffer) {
        // Append to existing file using synchronous append for better performance
        fs.appendFileSync(filePath, nodesBuffer, 'utf8');
        nodesBuffer = ''; // Clear buffer after writing
      }
    }
    
    // Progress reporting and garbage collection
    if (batchIndex % 10 === 0) {
      console.log(`Nodes processed: ${processedNodes} (batch ${batchIndex + 1})`);
      
      if (global.gc) {
        global.gc();
      }
    }
    
    batchIndex++;
  }

  if (nodesBuffer) {
    fs.appendFileSync(filePath, nodesBuffer, 'utf8');
  }

  console.log(`CSV file created at ${filePath}`);

  // Force garbage collection if available
  if (global.gc) {
    global.gc();
  }

  // Write relationships to CSV file in batches for memory efficiency
  const relationshipsFilePath = path.join(__dirname, "relationships.csv");
  const relationshipsHeaders = ":START_ID,:END_ID,:TYPE";

  // Initialize the file with headers using synchronous write for better performance
  fs.writeFileSync(relationshipsFilePath, `${relationshipsHeaders}\n`, 'utf8');

  // Process relationships in smaller memory-safe batches
  const MEMORY_SAFE_BATCH_SIZE = 10; // Increased for better performance
  let relationshipsBuffer = '';

  // Prepare the statement for better performance
  const relationshipStmt = db.prepare("SELECT url, outlinks FROM entries WHERE outlinks IS NOT NULL AND outlinks != '[]' ORDER BY url LIMIT ? OFFSET ?");

  console.log('Processing relationships...');
  batchIndex = 0;
  let processedRelationships = 0;
  
  while (true) {
    const offset = batchIndex * BATCH_SIZE;
    const batch = relationshipStmt.all(BATCH_SIZE, offset);
    
    // If no more rows, break the loop
    if (batch.length === 0) break;
    
    // Build batch content as string for better performance
    let batchContent = '';
    for (const entry of batch) {
      const outlinksArr = parseOutlinks(entry.outlinks);
      if (outlinksArr.length === 0) continue;
      
      for (const outlinkUrl of outlinksArr) {
        if (FILTER_RELATIONSHIPS_TO_EXISTING_NODES && !validNodeUrls.has(outlinkUrl)) continue;
        batchContent += `${escapeCsvField(entry.url)},${escapeCsvField(outlinkUrl)},LINKS_TO\n`;
      }
    }
    
    relationshipsBuffer += batchContent;
    processedRelationships += batch.length;
    
    // Write to file periodically to avoid memory issues
    if (batchIndex % MEMORY_SAFE_BATCH_SIZE === 0 || batch.length < BATCH_SIZE) {
      if (relationshipsBuffer) {
        // Append to existing file using synchronous append for better performance
        fs.appendFileSync(relationshipsFilePath, relationshipsBuffer, 'utf8');
        relationshipsBuffer = ''; // Clear buffer after writing
      }
    }
    
    // Progress reporting and garbage collection
    if (batchIndex % 10 === 0) {
      console.log(`Relationships processed: ${processedRelationships} (batch ${batchIndex + 1})`);
      
      if (global.gc) {
        global.gc();
      }
    }
    
    batchIndex++;
  }

  if (relationshipsBuffer) {
    fs.appendFileSync(relationshipsFilePath, relationshipsBuffer, 'utf8');
  }

  console.log(`Relationships CSV file created at ${relationshipsFilePath}`);

  const t2 = performance.now();
  const executionTimeMs = t2 - t1;
  const executionTimeMin = (executionTimeMs / 60000).toFixed(2);
  console.log(`Execution time: ${executionTimeMs.toFixed(0)} ms (${executionTimeMin} minutes)`);
  console.log(`Total nodes processed: ${validNodeUrls.size}`);

  // Close the database connection
  db.close();
}

// Run the export
exportToCSV().catch(console.error);
