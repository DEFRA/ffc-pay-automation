const { defineConfig } = require('cypress')
const createBundler = require('@bahmutov/cypress-esbuild-preprocessor')
const { addCucumberPreprocessorPlugin } = require('@badeball/cypress-cucumber-preprocessor')
const createEsbuildPlugin = require('@badeball/cypress-cucumber-preprocessor/esbuild').default

module.exports = defineConfig({
  e2e: {
    supportFile: 'cypress/support/e2e.js',
    taskTimeout: 15 * 60 * 1000, // 15 minutes
    specPattern: 'cypress/e2e/features/**/*.feature',
    video: false,
    async setupNodeEvents (on, config) {

      await addCucumberPreprocessorPlugin(on, config)

      on(
        'file:preprocessor',
        createBundler({
          plugins: [createEsbuildPlugin(config)],
        })
      )

      const fs2 = require('fs')
      const path2 = require('path')
      const { exec } = require('child_process')
      const { spawn } = require('child_process')
      const routeCoverageFile = path2.join(
        __dirname,
        'cypress',
        'reports',
        'route-coverage.json'
      )

      function normaliseRoute (route) {
        return route
          .replace(/\/\d+/g, '/:id')
      }

      // Set the appropriate connection string BEFORE requiring modules that use it
      const env = config.env.env || 'local'
      const envForConnectionString = env === 'test' ? 'dev' : env
      const connectionStringKey = `connectionString${envForConnectionString.charAt(0).toUpperCase() + envForConnectionString.slice(1)}`
      process.env.connectionString = process.env[connectionStringKey] || process.env.connectionString

      const { emptyFolder } = require('./cypress/utils/empty-folder')
      const { sendMessage } = require('./cypress/utils/sendMessage')
      const sendMessagesBatch = require('./cypress/utils/sendMessagesBatch')
      const {
        startReceivingMessages,
        stopReceivingMessages,
        getReceivedMessages
      } = require('./cypress/utils/receiveMessage')

      const loadReportData = require('./cypress/utils/loadReportData')
      const downloadStatementsBlobById = require('./cypress/utils/downloadStatementsBlobById')
      const downloadPaymentsBlobById = require('./cypress/utils/downloadPaymentsBlobById')
      const uploadFileToBlobStorage = require('./cypress/utils/uploadFileToBlobStorage')
      const generateJWT = require('./cypress/utils/generateJWT')
      const databaseQuery = require('./cypress/utils/databaseQuery')
      const databaseInsert = require('./cypress/utils/databaseInsert')
      const generateAccessToken = require('./cypress/utils/generateAccessToken')

      config.env.KUBERNETES_NAMESPACE = process.env.KUBERNETES_NAMESPACE
      config.env.KUBERNETES_ALERTING_LABEL = process.env.KUBERNETES_ALERTING_LABEL
      config.env.KUBERNETES_DOC_NAMESPACE = process.env.KUBERNETES_DOC_NAMESPACE
      config.env.KUBERNETES_DOC_ALERTING_LABEL = process.env.KUBERNETES_DOC_ALERTING_LABEL
      const configuredDownloadDir = process.env.FILE_DOWNLOAD_LOCATION_LOCALENV
      config.env.FILE_DOWNLOAD_LOCATION_LOCALENV = configuredDownloadDir && path2.isAbsolute(configuredDownloadDir)
        ? configuredDownloadDir
        : path2.join(__dirname, 'cypress', 'downloads')
      fs2.mkdirSync(config.env.FILE_DOWNLOAD_LOCATION_LOCALENV, { recursive: true })

      try {
        on('task', {
          writeFailureReport (report) {
            const fs = require('fs')
            const path = require('path')

            const sanitise = (value) =>
              value
                .replace('.feature', '')
                .replace(/\(example #\d+\)/gi, '')
                .replace(/[<>:"/\\|?*]/g, '')
                .replace(/\s+/g, '_')
                .trim()

            const now = new Date()

            const dateFolder = now.toISOString().split('T')[0]

            const timeFile =
    now.toTimeString().split(' ')[0].replace(/:/g, '-')

            const feature = sanitise(report.feature)
            const scenario = sanitise(report.scenario)

            const reportDir = path.join(
              __dirname,
              'errors',
              dateFolder,
              feature,
              scenario
            )

            fs.mkdirSync(reportDir, { recursive: true })

            const markdown = `# Payments and Docs DEFRA FFC Failure Investigation Report

## Feature

${report.feature}

## Scenario

${report.scenario}

## Status

${report.status}

## Environment

${report.environment}

## Duration

${report.duration}ms

## URL

${report.url}

## Error

${report.error}

## Step Failed on:

${report.lastStep}

## Executed Steps

${
  report.steps.length
    ? report.steps.map(step => `- ${step}`).join('\n')
    : 'No steps captured'
}

## Screenshots

${
  report.screenshots.length
    ? report.screenshots.map(path => `- ${path}`).join('\n')
    : 'No screenshots captured'
}

## Stack Trace


${report.stack}


## Business Context

FRN

${report.businessContext?.frn ?? 'Unknown'}

Agreement Number

${report.businessContext?.agreementNumber ?? 'Unknown'}

Contract Number

${report.businessContext?.contractNumber ?? 'Unknown'}

Invoice Number

${report.businessContext?.invoiceNumber ?? 'Unknown'}

Scheme

${report.businessContext?.scheme ?? 'Unknown'}

SBI

${report.businessContext?.sbi ?? 'Unknown'}

## Processing Logs


${report.processingLogs ?? 'No processing logs captured'}


## Enrichment Logs


${report.enrichmentLogs ?? 'No enrichment logs captured'}


## Submission Logs


${report.submissionLogs ?? 'No submission logs captured'}


## Tracking Logs

${report.trackingLogs ?? 'No tracking logs captured'}

---

## LLM Prompt

Analyse this Cypress test failure.

Determine:

1. Likely root cause
2. Supporting evidence
3. Whether this is:
   - Automation issue
   - Application defect
   - Environment issue
4. Suggested fix
5. Suggested investigation path

Only use information supplied in this report.
`

            fs.writeFileSync(
              path.join(reportDir, `${timeFile}.md`),
              markdown
            )

            return null
          },
          recordRoute (route) {
            route = normaliseRoute(route)

            if (route === '/') {
              return null
            }

            let routes = []

            if (fs2.existsSync(routeCoverageFile)) {
              try {
                routes = JSON.parse(
                  fs2.readFileSync(routeCoverageFile, 'utf8')
                )
              } catch {
                routes = []
              }
            }

            if (!Array.isArray(routes)) {
              routes = []
            }

            if (!routes.includes(route)) {
              routes.push(route)
            }

            fs2.writeFileSync(
              routeCoverageFile,
              JSON.stringify(routes, null, 2)
            )

            return null
          },
          emptyFolder: (folderPath) => emptyFolder(folderPath),

          sendMessagesBatch ({ messages, topicName }) {
            return sendMessagesBatch({ messages, topicName })
          },

          sendMessage ({ messageBody, topicName }) {
            return sendMessage({ messageBody, topicName })
          },

          startMessageReception (topicName) {
            startReceivingMessages (topicName)
            return null
          },

          stopMessageReception () {
            stopReceivingMessages()
            return null
          },

          fetchReceivedMessages (topicName) {
            return getReceivedMessages(topicName)
          },

          generateJWT () {
            return generateJWT()
          },

          generateAccessToken () {
            return generateAccessToken()
          },

          readFileIfExists (filePath) {
            if (fs2.existsSync(filePath)) {
              return JSON.parse(fs2.readFileSync(filePath, 'utf8'))
            }
            return null
          },

          writeFile ({ filePath, data }) {
            fs2.writeFileSync(filePath, JSON.stringify(data, null, 2))
            return `File updated: ${filePath}`
          },

          fileExists (filePath) {
            return fs2.existsSync(path2.resolve(__dirname, filePath))
          },

          startDPSService () {
            const dir = process.env.WSL_TEST_DIR
            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }
            const shellCommand = `cd ${dir} && ./stop -v && cd .. && cd ffc-pay-dps && cd scripts && ./start`

            return new Promise((resolve) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })
              let output = ''

              const timeout = setTimeout(() => child.kill('SIGTERM'), 30000)

              child.stdout.on('data', (d) => (output += d.toString()))
              child.stderr.on('data', (d) => (output += d.toString()))

              child.on('close', () => {
                clearTimeout(timeout)
                resolve(output)
              })
            })
          },
          restartStatementData () {
            const dir = process.env.WSL_TEST_DIR

            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }

            const shellCommand = `cd ${dir} && cd .. && cd ffc-doc-statement-data && docker compose restart `

            return new Promise((resolve, reject) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })

              let output = ''

              child.stdout.on('data', d => {
                output += d.toString()
              })
              child.stderr.on('data', d => {
                output += d.toString()
              })
              child.on('close', code => {
                code === 0
                  ? resolve(output)
                  : reject(new Error(`restartStatementData failed with code ${code}`))
              })
            })
          },

          restartLocalPayEnv () {
            const dir = process.env.WSL_TEST_DIR
            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }

            const shellCommand = `cd ${dir} && ./stop -v && ./start -p`

            return new Promise((resolve, reject) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })
              let output = ''

              child.stdout.on('data', (d) => (output += d.toString()))
              child.stderr.on('data', (d) => (output += d.toString()))

              child.on('close', (code) => {
                code === 0 ? resolve(output) : reject(new Error(`restartLocalPayEnv failed with code ${code}`))
              })
            })
          },

          restartLocalEnv () {
            const dir = process.env.WSL_TEST_DIR
            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }

            const shellCommand = `cd ${dir} && ./stop -v && ./start`

            return new Promise((resolve, reject) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })
              let output = ''

              child.stdout.on('data', (d) => (output += d.toString()))
              child.stderr.on('data', (d) => (output += d.toString()))

              child.on('close', (code) => {
                code === 0 ? resolve(output) : reject(new Error(`restartLocalEnv failed with code ${code}`))
              })
            })
          },

          restartLocalDocEnv () {
            const dir = process.env.WSL_TEST_DIR
            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }
            const shellCommand = `cd ${dir} && ./stop -v && ./start -d`

            return new Promise((resolve, reject) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })
              let output = ''

              child.stdout.on('data', (d) => (output += d.toString()))
              child.stderr.on('data', (d) => (output += d.toString()))

              child.on('close', (code) => {
                code === 0 ? resolve(output) : reject(new Error(`restartLocalDocEnv failed with code ${code}`))
              })
            })
          },

          closeAllServices () {
            const dir = process.env.WSL_TEST_DIR
            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }
            const shellCommand = `cd ${dir} && ./stop -v`

            return new Promise((resolve, reject) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })
              let output = ''

              child.stdout.on('data', (d) => (output += d.toString()))
              child.stderr.on('data', (d) => (output += d.toString()))

              child.on('close', (code) => {
                code === 0 ? resolve(output) : reject(new Error(`closeAllServices failed with code ${code}`))
              })
            })
          },

          async startLocalDocEnv () {
            const dirs = [
              process.env.WSL_DOC_STATEMENT_DATA_DIR,
              process.env.WSL_DOC_STATEMENT_CONSTRUCTOR_DIR,
              process.env.WSL_DOC_STATEMENT_GENERATOR_DIR,
              process.env.WSL_DOC_STATEMENT_PUBLISHER_DIR,
              process.env.WSL_DOC_STATEMENT_RECEIVER_DIR
            ]

            dirs.forEach((dir) => {
              const child = spawn('wsl', ['bash', '-ic', `cd ${dir} && ./start`], {
                stdio: 'pipe',
                detached: true
              })
              child.unref()
            })

            await new Promise((res) => setTimeout(res, 60000))
            return 'All local doc environments restarted successfully'
          },

          async databaseQuery ({ env, databaseName, sqlStatement }) {
            return databaseQuery (env, databaseName, sqlStatement)
          },

          async databaseInsert ({ env, databaseName, sqlStatement }) {
            return databaseInsert (env, databaseName, sqlStatement)
          },

          async fetchStatementsBlobById ({ env, container, dir, year }) {
            await downloadStatementsBlobById(env, container, dir, year)
            return null
          },

          async fetchPaymentsBlobById ({ env, container, dir, scheme }) {
            await downloadPaymentsBlobById (env, container, dir, scheme)
            return null
          },

          async uploadFileToBlobStorage ({ env, container, dir, scheme }) {
            await uploadFileToBlobStorage(env, container, dir, scheme)
            return null
          },

          clickNextButtonUntilOnLastPage () {
            return null
          },

          getPodLogs ({ namespace, label }) {
            return new Promise((resolve, reject) => {
              if (!namespace || !label) {
                return reject(new Error(
                  `Kubernetes namespace/label not configured (namespace: ${namespace}, label: ${label})`
                ))
              }

              const kubeconfig = process.env.KUBECONFIG
              const kubeconfigArg = kubeconfig ? ` --kubeconfig="${kubeconfig}"` : ''
              const cmd = `kubectl${kubeconfigArg} logs -n ${namespace} -l ${label} --tail=200`

              console.log('RUNNING:', cmd)

              exec(cmd, (err, stdout, stderr) => {
                console.log('STDOUT:', stdout)
                console.log('STDERR:', stderr)

                if (err) {
                  return reject(stderr || err)
                }
                resolve(stdout)
              })
            })
          },
          restartDeployment ({ namespace, deployment }) {
            return new Promise((resolve) => {
              if (!namespace || !deployment) {
                return resolve(`Restart skipped (namespace: ${namespace}, deployment: ${deployment})`)
              }

              const kubeconfig = process.env.KUBECONFIG ||
                `${process.env.HOME || '/root'}/.kube/config`
              const base = `kubectl --kubeconfig="${kubeconfig}" -n ${namespace}`
              const cmd = `${base} rollout restart deployment/${deployment} && ` +
                `${base} rollout status deployment/${deployment} --timeout=180s`

              console.log('RUNNING:', cmd)

              // Non-fatal: the pipeline identity may lack permission to restart
              exec(cmd, (err, stdout, stderr) => {
                if (err) {
                  console.warn(`Restart of ${deployment} failed:`, stderr || err.message)
                  return resolve(`Restart of ${deployment} failed: ${stderr || err.message}`)
                }
                resolve(stdout)
              })
            })
          },
          getFilteredPodLogs ({ namespace, label, searchText }) {
            return new Promise((resolve) => {
              const kubeconfig = process.env.KUBECONFIG ||
                `${process.env.HOME || '/root'}/.kube/config`

              if (!kubeconfig) {
                return resolve(
                  `Logs unavailable for ${label}: KUBECONFIG is not configured`
                )
              }

              if (!namespace) {
                return resolve(
                  `Logs unavailable for ${label}: namespace is not configured`
                )
              }

              const cmd =
      `kubectl --kubeconfig="${kubeconfig}" ` +
      `logs -n ${namespace} -l ${label} --tail=1000 --prefix=true`

              console.log('RUNNING:', cmd)

              exec(cmd, (err, stdout, stderr) => {
                if (err) {
                  console.error(
                    `Failed to retrieve logs for ${label}:`,
                    stderr || err
                  )

                  return resolve(
                    `Logs unavailable for ${label}: ${stderr || err.message}`
                  )
                }

                const logLines = stdout
                  .split('\n')
                  .filter((line) => line.trim())

                if (!searchText) {
                  return resolve(
                    logLines.length > 0
                      ? logLines.join('\n')
                      : `No logs returned for ${label}`
                  )
                }

                const matchingLines = logLines.filter((line) =>
                  line.toLowerCase().includes(
                    String(searchText).toLowerCase()
                  )
                )

                return resolve(
                  matchingLines.length > 0
                    ? matchingLines.join('\n')
                    : `No log entries containing "${searchText}" were found for ${label}`
                )
              })
            })
          },

          getDockerLogs (containerName) {
            return new Promise((resolve, reject) => {
              const proc = spawn('docker', ['logs', containerName])
              let output = ''

              proc.stdout.on('data', (d) => (output += d.toString()))
              proc.stderr.on('data', (d) => (output += d.toString()))

              proc.on('close', () => resolve(output))
              proc.on('error', reject)
            })
          },

          loadReportData,

          // Reads a screenshot from disk and returns it as a base64 string
          // so it can be embedded as a data URI in the Mochawesome HTML report.
          // This makes the report fully self-contained for upload to Jira.
          readScreenshotAsBase64 (filePath) {
            if (fs2.existsSync(filePath)) {
              return fs2.readFileSync(filePath).toString('base64')
            }
            return null
          },
          //Deletes ManualPaymentFiles generated by running the manual payment feature file scenario
          //This does not delete anything needed to run the test, only the files generated with integers after the _
          //EG : FFC_MANUAL_BATCH_Valid will not be deleted, but FFC_MANUAL_BATCH_2020212314 will be deleted.
          deleteGeneratedManualPaymentFiles () {
            const fixturesDir = path2.join(__dirname, 'cypress', 'fixtures')

            const files = fs2.readdirSync(fixturesDir)

            files
              .filter(file => /^FFC_Manual_Batch_\d+\.(csv|txt)$/i.test(file))
              .forEach(file => {
                fs2.unlinkSync(path2.join(fixturesDir, file))
              })

            return null
          },
          randomizeBulkClosureCsv (fileName) {
            const filePath = path2.resolve(
              __dirname,
              'cypress',
              'fixtures',
              `${fileName}.csv`
            )

            return fs2.promises.readFile(filePath, 'utf8')
              .then((csv) => {
                const rows = csv
                  .trim()
                  .split(/\r?\n/)
                  .map((row) => {
                    const columns = row.split(',')

                    // Column 2 - FRN
                    columns[1] = String(
                      Math.floor(1000000000 + Math.random() * 9000000000)
                    )

                    // Column 3 - Agreement Number
                    columns[2] = `AGR${Math.floor(
                      100000 + Math.random() * 900000
                    )}`

                    return columns.join(',')
                  })

                return fs2.promises.writeFile(
                  filePath,
                  `${rows.join('\n')}\n`
                )
              })
              .then(() => null)
              .catch((error) => {
                console.error(`Failed to randomize ${fileName}.csv:`, error)
                throw error
              })
          },

          truncatePaymentTables () {
            const dir = process.env.WSL_TEST_DIR

            if (!dir) {
              throw new Error('⚠️ WSL_TEST_DIR not set in .env')
            }

            const shellCommand = `
docker exec ffc-pay-processing-ffc-pay-processing-postgres-1 psql -U postgres -d ffc_pay_processing -c 'TRUNCATE TABLE public."paymentRequests" RESTART IDENTITY CASCADE;'

docker exec ffc-pay-processing-ffc-pay-processing-postgres-1 psql -U postgres -d ffc_pay_processing -c 'TRUNCATE TABLE public."autoHolds" RESTART IDENTITY CASCADE;'

docker exec ffc-pay-request-editor-ffc-pay-request-editor-postgres-1 psql -U postgres -d ffc_pay_request_editor -c 'TRUNCATE TABLE public."paymentRequests" RESTART IDENTITY CASCADE;'

docker exec ffc-pay-submission-ffc-pay-submission-postgres-1 psql -U postgres -d ffc_pay_submission -c 'TRUNCATE TABLE public."paymentRequests" RESTART IDENTITY CASCADE;'

docker exec ffc-pay-tracking-ffc-pay-tracking-postgres-1 psql -U postgres -d ffc_pay_tracking -c 'TRUNCATE TABLE public."reportData" RESTART IDENTITY CASCADE;'

docker exec ffc-pay-event-hub-ffc-pay-event-hub-postgres-1 psql -U postgres -d ffc_pay_event_hub -c 'TRUNCATE TABLE public."payments" RESTART IDENTITY CASCADE;'
`

            return new Promise((resolve, reject) => {
              const child = spawn('wsl', ['bash', '-ic', shellCommand], { stdio: 'pipe' })

              let output = ''

              child.stdout.on('data', d => {
                output += d.toString()
              })

              child.stderr.on('data', d => {
                output += d.toString()
              })

              child.on('close', code => {
                console.log(output)

                code === 0
                  ? resolve(output)
                  : reject(new Error(`truncatePaymentTables failed with code ${code}\n${output}`))

              })
            })
          }
        })
      } catch (err) {
        console.error('TASK REGISTRATION FAILED:', err)
      }
      return config
    },
    reporter: 'mochawesome',
    reporterOptions: {
      reportDir: 'cypress/reports/mocha',
      overwrite: false,
      html: false,
      json: true,
      charts: true,
      code: false,
      autoOpen: false,
      quiet: true,
      inlineAssets: true
    }
  }
})